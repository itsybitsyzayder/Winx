import { useEffect, useRef, useState } from 'react';

export default function DropdownMenu({
  trigger,
  children,
  align = 'right',
  menuClassName = '',
  menuStyle,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const handleOutsideClick = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const close = () => setOpen(false);
  const toggle = (event) => {
    if (event) event.stopPropagation();
    setOpen((prev) => !prev);
  };

  return (
    <div className="winx-dropdown-wrap" ref={wrapRef}>
      {trigger({ open, toggle, close })}
      {open && (
        <div
          className={`winx-dropdown-menu ${align === 'left' ? 'winx-dropdown-menu-left' : ''} ${menuClassName}`}
          style={menuStyle}
          role="menu"
        >
          {typeof children === 'function' ? children({ close }) : children}
        </div>
      )}
    </div>
  );
}
