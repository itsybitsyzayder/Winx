import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { defaultChatService } from '../services/chat/chatService.js';
import { isAbortError, normalizeProviderError } from '../services/ai/errors.js';
import {
  ConversationError,
  defaultConversationService,
  generateTitleFromMessage,
} from '../services/conversations/conversationService.js';
import {
  ProjectError,
  defaultProjectService,
} from '../services/projects/projectService.js';
import { defaultHybridSearchService } from '../services/retrieval/hybridSearchService.js';
import { buildRetrievalContext } from '../services/retrieval/contextBuilder.js';
import { defaultMemoryRetrievalService } from '../services/memory/memoryRetrievalService.js';
import { buildMemoryContext } from '../services/memory/memoryContextBuilder.js';
import { defaultPersonalizationService } from '../services/personalization/personalizationService.js';
import { buildPersonalizationContext } from '../services/personalization/personalizationContextBuilder.js';
import { defaultStoryRetrievalService } from '../services/story/storyRetrievalService.js';
import { buildStoryIntelligenceContext } from '../services/story/storyContextBuilder.js';

function writeSseEvent(res, eventName, payload) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function sendNormalizedError(res, err) {
  if (err instanceof ConversationError || err instanceof ProjectError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        retryable: false,
      },
    });
  }
  const normalized = normalizeProviderError(err);
  return res.status(normalized.status).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      retryable: normalized.retryable,
    },
  });
}

export function createChatRoutes({
  authMiddleware = authenticate,
  chatService = defaultChatService,
  conversationService = defaultConversationService,
  projectService = defaultProjectService,
  hybridSearchService = defaultHybridSearchService,
  memoryRetrievalService = defaultMemoryRetrievalService,
  personalizationService = defaultPersonalizationService,
  storyRetrievalService = defaultStoryRetrievalService,
} = {}) {
  const router = Router();

  // POST /api/chat/completions
  // Protected endpoint supporting persistent conversations, server-side project-specific
  // instructions, and SSE streaming (default) or JSON responses (`stream: false`).
  router.post('/completions', authMiddleware, async (req, res) => {
    const {
      model,
      messages,
      generationConfig,
      stream = true,
      conversationId = null,
      projectId = null,
      clientMessageId = null,
      retry = false,
      replaceMessageId = null,
      continueMessageId = null,
      persist = true,
    } = req.body ?? {};

    // 1. Validate model, provider availability, messages, and context budget BEFORE any DB writes or SSE headers.
    let prepared;
    try {
      prepared = chatService.prepareRequest({ modelId: model, messages, generationConfig });
    } catch (err) {
      return sendNormalizedError(res, err);
    }

    // 2. Persist conversation & latest user message, then resolve server-side project instructions & RAG retrieval.
    const shouldPersist = Boolean(conversationService && persist !== false);
    let activeConversation = null;
    let savedUserMessage = null;
    let globalInstructionsContext = '';
    let personalizationContext = '';
    let projectContext = null;
    let globalMemoryContext = '';
    let projectMemoryContext = '';
    let usedMemories = [];
    let storyIntelligenceContext = '';
    let retrievalContext = '';
    let retrievedSources = [];

    if (shouldPersist) {
      try {
        const latestUser = prepared.messages[prepared.messages.length - 1];

        if (conversationId) {
          activeConversation = await conversationService.getConversation({
            userId: req.user.id,
            conversationId,
          });
        } else {
          activeConversation = await conversationService.createConversation({
            userId: req.user.id,
            title: generateTitleFromMessage(latestUser.content),
            titleIsCustom: false,
            projectId,
          });
        }

        // Load global personalization settings & global custom instructions (best-effort; never breaks chat).
        if (personalizationService) {
          try {
            const [settingsRow, instructionsRow] = await Promise.all([
              personalizationService.getPersonalizationSettings({ userId: req.user.id }),
              personalizationService.getGlobalInstructions({ userId: req.user.id }),
            ]);
            const builtPers = buildPersonalizationContext({
              settings: settingsRow,
              globalInstructions: instructionsRow,
            });
            globalInstructionsContext = builtPers.globalInstructionsContext;
            personalizationContext = builtPers.personalizationContext;
          } catch {
            globalInstructionsContext = '';
            personalizationContext = '';
          }
        }

        if (projectService && activeConversation.project_id) {
          projectContext = await projectService.getActiveProjectInstructions({
            userId: req.user.id,
            projectId: activeConversation.project_id,
          });
        }

        // Retrieve approved global + strictly scoped project memories (best-effort; never breaks chat).
        if (memoryRetrievalService && latestUser?.content) {
          try {
            const memOutcome = await memoryRetrievalService.retrieveForChat({
              userId: req.user.id,
              projectId: activeConversation.project_id ?? null,
              query: latestUser.content,
            });
            const builtMem = buildMemoryContext({
              globalMemories: memOutcome.globalMemories,
              projectMemories: memOutcome.projectMemories,
            });
            globalMemoryContext = builtMem.globalMemoryContext;
            projectMemoryContext = builtMem.projectMemoryContext;
            usedMemories = builtMem.usedMemories;
          } catch {
            globalMemoryContext = '';
            projectMemoryContext = '';
            usedMemories = [];
          }
        }

        // Retrieve approved project-scoped Story Intelligence (ONLY for project conversations; best-effort).
        if (storyRetrievalService && activeConversation.project_id && latestUser?.content) {
          try {
            const storyOutcome = await storyRetrievalService.retrieveForChat({
              userId: req.user.id,
              projectId: activeConversation.project_id,
              query: latestUser.content,
            });
            const builtStory = buildStoryIntelligenceContext(storyOutcome);
            storyIntelligenceContext = builtStory.storyContext;
          } catch {
            storyIntelligenceContext = '';
          }
        }

        // Execute strictly scoped hybrid retrieval (general -> project_id IS NULL; project -> that project only).
        if (hybridSearchService && latestUser?.content) {
          try {
            const searchOutcome = await hybridSearchService.search({
              userId: req.user.id,
              projectId: activeConversation.project_id ?? null,
              query: latestUser.content,
            });
            const built = buildRetrievalContext({ passages: searchOutcome.results });
            retrievalContext = built.contextText;
            retrievedSources = built.sources;
          } catch {
            // Retrieval is best-effort; never block chat if embeddings or RPCs aren't ready yet.
            retrievalContext = '';
            retrievedSources = [];
          }
        }

        // Re-validate context budget with personalization, project instructions, memories, story intelligence & RAG included.
        if (
          globalInstructionsContext ||
          personalizationContext ||
          projectContext ||
          globalMemoryContext ||
          projectMemoryContext ||
          storyIntelligenceContext ||
          retrievalContext
        ) {
          prepared = chatService.prepareRequest({
            modelId: model,
            messages,
            generationConfig,
            globalInstructionsContext,
            personalizationContext,
            projectContext,
            globalMemoryContext,
            projectMemoryContext,
            storyIntelligenceContext,
            retrievalContext,
          });
        }

        if (!retry && !continueMessageId) {
          const saved = await conversationService.saveMessage({
            userId: req.user.id,
            conversationId: activeConversation.id,
            role: 'user',
            content: latestUser.content,
            status: 'completed',
            clientMessageId,
          });
          savedUserMessage = saved.message;
        }

        // If regenerating an existing assistant message, remove the old one cleanly
        if (replaceMessageId && typeof conversationService.deleteMessage === 'function') {
          await conversationService
            .deleteMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              messageId: replaceMessageId,
            })
            .catch(() => {});
        }

        const updatedConv = await conversationService.updateConversationActivity({
          userId: req.user.id,
          conversationId: activeConversation.id,
          autoTitleFrom: latestUser.content,
        });
        if (updatedConv) {
          activeConversation = updatedConv;
        }
      } catch (err) {
        return sendNormalizedError(res, err);
      }
    }

    // 3. Non-streaming JSON mode
    if (stream === false) {
      const controller = new AbortController();
      const handleClose = () => {
        if (!res.writableEnded) {
          controller.abort();
        }
      };
      res.on('close', handleClose);

      try {
        const result = await chatService.generateCompletion({
          modelId: model,
          messages,
          generationConfig,
          globalInstructionsContext,
          personalizationContext,
          projectContext,
          globalMemoryContext,
          projectMemoryContext,
          storyIntelligenceContext,
          retrievalContext,
          signal: controller.signal,
        });
        res.off('close', handleClose);

        let savedAssistant = null;
        if (shouldPersist && activeConversation) {
          const assistantMeta = {};
          if (retrievedSources.length > 0) assistantMeta.sources = retrievedSources;
          if (usedMemories.length > 0) assistantMeta.memories = usedMemories;

          if (continueMessageId && typeof conversationService.appendToMessage === 'function') {
            savedAssistant = await conversationService.appendToMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              messageId: continueMessageId,
              appendedText: result.message.content,
              metadata: assistantMeta,
            });
          } else {
            const saved = await conversationService.saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: result.message.content,
              model: result.displayName || result.model,
              status: 'completed',
              metadata: assistantMeta,
            });
            savedAssistant = saved.message;
          }
          await conversationService.updateConversationActivity({
            userId: req.user.id,
            conversationId: activeConversation.id,
          });
        }

        return res.json({
          ...result,
          sources: retrievedSources,
          memories: usedMemories,
          conversationId: activeConversation?.id ?? null,
          conversationTitle: activeConversation?.title ?? null,
          userMessageId: savedUserMessage?.id ?? null,
          assistantMessageId: savedAssistant?.id ?? null,
        });
      } catch (err) {
        res.off('close', handleClose);
        const normalized = normalizeProviderError(err);

        if (shouldPersist && activeConversation && normalized.code !== 'GENERATION_ABORTED') {
          await conversationService
            .saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: '',
              model: prepared.model.displayName,
              status: 'failed',
              metadata: { errorCode: normalized.code },
            })
            .catch(() => {});
        }

        if (normalized.code === 'GENERATION_ABORTED' || res.writableEnded) {
          return res.end();
        }
        return res.status(normalized.status).json({
          error: {
            code: normalized.code,
            message: normalized.message,
            retryable: normalized.retryable,
            conversationId: activeConversation?.id ?? null,
          },
        });
      }
    }

    // 4. Streaming SSE mode
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    const controller = new AbortController();
    let finalized = false;
    let accumulatedText = '';

    const finalize = () => {
      if (finalized) return false;
      finalized = true;
      return true;
    };

    const handleDisconnect = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', handleDisconnect);

    try {
      const result = await chatService.streamCompletion({
        modelId: model,
        messages,
        generationConfig,
        globalInstructionsContext,
        personalizationContext,
        projectContext,
        globalMemoryContext,
        projectMemoryContext,
        storyIntelligenceContext,
        retrievalContext,
        signal: controller.signal,
        onStart(meta) {
          writeSseEvent(res, 'start', {
            ...meta,
            sources: retrievedSources,
            memories: usedMemories,
            conversationId: activeConversation?.id ?? null,
            conversationTitle: activeConversation?.title ?? null,
            projectId: activeConversation?.project_id ?? null,
            userMessageId: savedUserMessage?.id ?? null,
          });
        },
        onDelta(text) {
          if (!controller.signal.aborted && !finalized) {
            accumulatedText += text;
            writeSseEvent(res, 'delta', { text });
          }
        },
      });

      if (controller.signal.aborted) {
        if (shouldPersist && activeConversation && accumulatedText.trim().length > 0) {
          await conversationService
            .saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: accumulatedText,
              model: prepared.model.displayName,
              status: 'interrupted',
            })
            .catch(() => {});
          await conversationService
            .updateConversationActivity({
              userId: req.user.id,
              conversationId: activeConversation.id,
            })
            .catch(() => {});
        }
      } else if (finalize()) {
        let savedAssistant = null;
        if (shouldPersist && activeConversation) {
          const assistantMeta = {};
          if (retrievedSources.length > 0) assistantMeta.sources = retrievedSources;
          if (usedMemories.length > 0) assistantMeta.memories = usedMemories;

          if (continueMessageId && typeof conversationService.appendToMessage === 'function') {
            savedAssistant = await conversationService.appendToMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              messageId: continueMessageId,
              appendedText: result.text || accumulatedText,
              metadata: assistantMeta,
            });
          } else {
            const saved = await conversationService.saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: result.text || accumulatedText,
              model: result.displayName || result.model,
              status: 'completed',
              metadata: assistantMeta,
            });
            savedAssistant = saved.message;
          }
          await conversationService.updateConversationActivity({
            userId: req.user.id,
            conversationId: activeConversation.id,
          });
        }

        writeSseEvent(res, 'done', {
          model: result.model,
          displayName: result.displayName,
          provider: result.provider,
          usage: result.usage,
          finishReason: 'stop',
          sources: retrievedSources,
          memories: usedMemories,
          conversationId: activeConversation?.id ?? null,
          conversationTitle: activeConversation?.title ?? null,
          assistantMessageId: savedAssistant?.id ?? null,
        });
      }
    } catch (err) {
      const aborted = controller.signal.aborted || isAbortError(err);

      if (aborted) {
        if (shouldPersist && activeConversation && accumulatedText.trim().length > 0) {
          await conversationService
            .saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: accumulatedText,
              model: prepared.model.displayName,
              status: 'interrupted',
            })
            .catch(() => {});
        }
      } else if (finalize()) {
        const normalized = normalizeProviderError(err);
        if (shouldPersist && activeConversation) {
          await conversationService
            .saveMessage({
              userId: req.user.id,
              conversationId: activeConversation.id,
              role: 'assistant',
              content: accumulatedText,
              model: prepared.model.displayName,
              status: 'failed',
              metadata: { errorCode: normalized.code },
            })
            .catch(() => {});
        }

        writeSseEvent(res, 'error', {
          code: normalized.code,
          message: normalized.message,
          retryable: normalized.retryable,
          conversationId: activeConversation?.id ?? null,
        });
      }
    } finally {
      res.off('close', handleDisconnect);
      if (!res.writableEnded) {
        res.end();
      }
    }

    return undefined;
  });

  return router;
}

export default createChatRoutes();
