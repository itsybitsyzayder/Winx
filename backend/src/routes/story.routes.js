import { Router } from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { StoryError } from '../services/story/storyConstants.js';
import { defaultStoryService } from '../services/story/storyService.js';
import { defaultStoryContinuityService } from '../services/story/storyContinuityService.js';
import { defaultStoryExtractionService } from '../services/story/storyExtractionService.js';

function sendStoryError(res, err) {
  if (err instanceof StoryError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }
  return res.status(500).json({
    error: {
      code: 'STORY_INTERNAL_ERROR',
      message: 'An unexpected error occurred while processing the story intelligence request.',
    },
  });
}

export function createStoryRoutes({
  authMiddleware = authenticate,
  storyService = defaultStoryService,
  continuityService = defaultStoryContinuityService,
  extractionService = defaultStoryExtractionService,
} = {}) {
  const router = Router();

  // ==========================================================================
  // CHARACTERS
  // ==========================================================================
  router.get('/projects/:projectId/characters', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.listCharacters({
        userId: req.user.id,
        projectId: req.params.projectId,
        q: req.query.q || '',
        role: req.query.role || '',
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/characters', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.createCharacter({
        userId: req.user.id,
        projectId: req.params.projectId,
        payload: req.body ?? {},
      });
      return res.status(201).json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.get('/characters/:characterId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.getCharacter({
        userId: req.user.id,
        characterId: req.params.characterId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/characters/:characterId', authMiddleware, async (req, res) => {
    try {
      const character = await storyService.updateCharacter({
        userId: req.user.id,
        characterId: req.params.characterId,
        updates: req.body ?? {},
      });
      return res.json({ character });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.delete('/characters/:characterId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.deleteCharacter({
        userId: req.user.id,
        characterId: req.params.characterId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // CHARACTER RELATIONSHIPS
  // ==========================================================================
  router.get('/projects/:projectId/relationships', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.listRelationships({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/relationships', authMiddleware, async (req, res) => {
    try {
      const relationship = await storyService.createRelationship({
        userId: req.user.id,
        projectId: req.params.projectId,
        payload: req.body ?? {},
      });
      return res.status(201).json({ relationship });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/relationships/:relationshipId', authMiddleware, async (req, res) => {
    try {
      const relationship = await storyService.updateRelationship({
        userId: req.user.id,
        relationshipId: req.params.relationshipId,
        updates: req.body ?? {},
      });
      return res.json({ relationship });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.delete('/relationships/:relationshipId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.deleteRelationship({
        userId: req.user.id,
        relationshipId: req.params.relationshipId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // TIMELINE EVENTS
  // ==========================================================================
  router.get('/projects/:projectId/events', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.listEvents({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/events', authMiddleware, async (req, res) => {
    try {
      const event = await storyService.createEvent({
        userId: req.user.id,
        projectId: req.params.projectId,
        payload: req.body ?? {},
      });
      return res.status(201).json({ event });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.get('/events/:eventId', authMiddleware, async (req, res) => {
    try {
      const event = await storyService.getEvent({
        userId: req.user.id,
        eventId: req.params.eventId,
      });
      return res.json({ event });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/events/:eventId', authMiddleware, async (req, res) => {
    try {
      const event = await storyService.updateEvent({
        userId: req.user.id,
        eventId: req.params.eventId,
        updates: req.body ?? {},
      });
      return res.json({ event });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.delete('/events/:eventId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.deleteEvent({
        userId: req.user.id,
        eventId: req.params.eventId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // LOCATIONS
  // ==========================================================================
  router.get('/projects/:projectId/locations', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.listLocations({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/locations', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.createLocation({
        userId: req.user.id,
        projectId: req.params.projectId,
        payload: req.body ?? {},
      });
      return res.status(201).json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/locations/:locationId', authMiddleware, async (req, res) => {
    try {
      const location = await storyService.updateLocation({
        userId: req.user.id,
        locationId: req.params.locationId,
        updates: req.body ?? {},
      });
      return res.json({ location });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.delete('/locations/:locationId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.deleteLocation({
        userId: req.user.id,
        locationId: req.params.locationId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // STORY FACTS
  // ==========================================================================
  router.get('/projects/:projectId/facts', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.listFacts({
        userId: req.user.id,
        projectId: req.params.projectId,
        status: req.query.status || null,
        category: req.query.category || null,
        q: req.query.q || '',
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/facts', authMiddleware, async (req, res) => {
    try {
      const fact = await storyService.createFact({
        userId: req.user.id,
        projectId: req.params.projectId,
        payload: req.body ?? {},
      });
      return res.status(201).json({ fact });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/facts/:factId', authMiddleware, async (req, res) => {
    try {
      const fact = await storyService.updateFact({
        userId: req.user.id,
        factId: req.params.factId,
        updates: req.body ?? {},
      });
      return res.json({ fact });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.delete('/facts/:factId', authMiddleware, async (req, res) => {
    try {
      const result = await storyService.deleteFact({
        userId: req.user.id,
        factId: req.params.factId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // CONTINUITY TRACKING
  // ==========================================================================
  router.get('/projects/:projectId/continuity', authMiddleware, async (req, res) => {
    try {
      const result = await continuityService.listContinuityIssues({
        userId: req.user.id,
        projectId: req.params.projectId,
        reviewStatus: req.query.reviewStatus || null,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/projects/:projectId/continuity/check', authMiddleware, async (req, res) => {
    try {
      const result = await continuityService.runContinuityCheck({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.patch('/continuity/:issueId', authMiddleware, async (req, res) => {
    try {
      const { reviewStatus, resolutionNote } = req.body ?? {};
      const issue = await continuityService.updateContinuityIssue({
        userId: req.user.id,
        issueId: req.params.issueId,
        reviewStatus,
        resolutionNote,
      });
      return res.json({ issue });
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  // ==========================================================================
  // AI STORY ANALYSIS & CANDIDATE REVIEW
  // ==========================================================================
  router.post('/projects/:projectId/story-analysis', authMiddleware, async (req, res) => {
    try {
      const { chapterId = null, documentId = null, modelId = null } = req.body ?? {};
      const result = await extractionService.analyzeProjectSources({
        userId: req.user.id,
        projectId: req.params.projectId,
        chapterId,
        documentId,
        modelId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.get('/projects/:projectId/story-analysis/status', authMiddleware, async (req, res) => {
    try {
      const result = await extractionService.getAnalysisStatus({
        userId: req.user.id,
        projectId: req.params.projectId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.get('/projects/:projectId/story-analysis/candidates', authMiddleware, async (req, res) => {
    try {
      const result = await extractionService.listCandidates({
        userId: req.user.id,
        projectId: req.params.projectId,
        reviewStatus: req.query.reviewStatus || null,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/story-analysis/candidates/:candidateId/approve', authMiddleware, async (req, res) => {
    try {
      const { payload = null } = req.body ?? {};
      const result = await extractionService.approveCandidate({
        userId: req.user.id,
        candidateId: req.params.candidateId,
        payloadOverride: payload,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  router.post('/story-analysis/candidates/:candidateId/reject', authMiddleware, async (req, res) => {
    try {
      const result = await extractionService.rejectCandidate({
        userId: req.user.id,
        candidateId: req.params.candidateId,
      });
      return res.json(result);
    } catch (err) {
      return sendStoryError(res, err);
    }
  });

  return router;
}

export default createStoryRoutes();
