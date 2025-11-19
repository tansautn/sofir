import React, { useState, useRef, useEffect } from 'react';
import { AppSettings } from '../types/settings';
import { invoke } from '@tauri-apps/api/core';
import { RestoreIcon, RecordIcon, StopIcon } from './Icons';

interface FloatingTextareaProps {
  value: string;
  onChange: (value: string) => void;
  settings: AppSettings;
  isRecording?: boolean;
  onStartStop?: () => void;
  onRestoreMiniMode?: () => void;
}

export const FloatingTextarea: React.FC<FloatingTextareaProps> = ({
  value,
  onChange,
  settings,
  isRecording = false,
  onStartStop,
  onRestoreMiniMode,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  const [isManuallyResized, setIsManuallyResized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const resizeHandleRef = useRef<HTMLDivElement>(null);
  const dragHandleRef = useRef<HTMLDivElement>(null);

  const { floatingTextarea, miniMode } = settings;
  
  // In mini-mode, use window-level opacity instead of container opacity
  const opacity = miniMode ? 1.0 : (isFocused || isHovered 
    ? floatingTextarea.opacityFocus / 100 
    : floatingTextarea.opacityUnfocus / 100);

  // Auto-adjust height based on content
  useEffect(() => {
    if (!isManuallyResized && textareaRef.current) {
      const lineHeight = 24; // Approximate line height
      const minHeight = floatingTextarea.minRows * lineHeight;
      const scrollHeight = textareaRef.current.scrollHeight;
      const newHeight = Math.max(minHeight, scrollHeight);
      setHeight(newHeight);
    }
  }, [value, floatingTextarea.minRows, isManuallyResized]);

  // Handle manual resize with mouse
  useEffect(() => {
    if (!resizeHandleRef.current || !containerRef.current) return;

    let startY = 0;
    let startHeight = 0;

    const handleMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      startY = e.clientY;
      startHeight = containerRef.current?.offsetHeight || 0;
      setIsManuallyResized(true);

      const handleMouseMove = (e: MouseEvent) => {
        const deltaY = startY - e.clientY; // Inverted because we're at the bottom
        const newHeight = Math.max(
          floatingTextarea.minRows * 24,
          startHeight + deltaY
        );
        setHeight(newHeight);
      };

      const handleMouseUp = () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    };

    const resizeHandle = resizeHandleRef.current;
    resizeHandle.addEventListener('mousedown', handleMouseDown);

    return () => {
      resizeHandle.removeEventListener('mousedown', handleMouseDown);
    };
  }, [floatingTextarea.minRows]);

  // Set window opacity in mini-mode
  useEffect(() => {
    if (!miniMode) return;

    const setOpacity = async () => {
      try {
        const targetOpacity = isFocused || isHovered 
          ? floatingTextarea.opacityFocus / 100 
          : floatingTextarea.opacityUnfocus / 100;
        
        await invoke('set_window_opacity', { opacity: targetOpacity });
      } catch (error) {
        console.error('Failed to set window opacity:', error);
      }
    };

    setOpacity();
  }, [miniMode, isFocused, isHovered, floatingTextarea.opacityFocus, floatingTextarea.opacityUnfocus]);

  // Reset window opacity when exiting mini-mode
  useEffect(() => {
    if (!miniMode) {
      const resetOpacity = async () => {
        try {
          await invoke('set_window_opacity', { opacity: 1.0 });
        } catch (error) {
          console.error('Failed to reset window opacity:', error);
        }
      };
      resetOpacity();
    }
  }, [miniMode]);

  // Handle drag to move window (mini-mode only)
  useEffect(() => {
    if (!miniMode || !dragHandleRef.current) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return; // Only left click
      e.preventDefault();
      setIsDragging(true);
      
      const startX = e.clientX;
      const startY = e.clientY;

      const handleMouseMove = async (e: MouseEvent) => {
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;
        
        // Move the window via Tauri API
        try {
          await invoke('move_floating_window', { deltaX, deltaY });
        } catch (error) {
          console.error('Failed to move window:', error);
        }
      };

      const handleMouseUp = () => {
        setIsDragging(false);
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    };

    const dragHandle = dragHandleRef.current;
    dragHandle.addEventListener('mousedown', handleMouseDown);

    return () => {
      dragHandle.removeEventListener('mousedown', handleMouseDown);
    };
  }, [miniMode]);

  if (!floatingTextarea.enabled) return null;

  // In mini-mode, fill the entire window; in normal mode, use fixed positioning
  const containerClasses = miniMode
    ? 'fixed inset-0 z-50 flex flex-col'
    : 'fixed bottom-4 left-4 z-50 flex flex-col';

  return (
    <div
      ref={containerRef}
      className={containerClasses}
      style={{
        width: miniMode ? '100vw' : '400px',
        height: miniMode ? '100vh' : (height ? `${height}px` : 'auto'),
        maxWidth: miniMode ? 'none' : 'calc(100vw - 32px)',
        opacity,
        transition: isDragging ? 'none' : 'opacity 0.2s ease-in-out',
        borderRadius: '0',
        overflow: 'hidden',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Drag handle (mini-mode only) */}
      {miniMode && (
        <div
          ref={dragHandleRef}
          className="h-8 bg-gradient-to-r from-blue-600 to-purple-600 cursor-move flex items-center justify-between px-3"
          title="Drag to move window"
        >
          <span className="text-white text-xs font-semibold">SOFIR</span>
          <div className="flex gap-1">
            <div className="w-2 h-2 bg-white/60 rounded-full"></div>
            <div className="w-2 h-2 bg-white/60 rounded-full"></div>
            <div className="w-2 h-2 bg-white/60 rounded-full"></div>
          </div>
        </div>
      )}

      {/* Resize handle */}
      {!miniMode && (
        <div
          ref={resizeHandleRef}
          className="h-2 bg-gray-600 hover:bg-blue-500 cursor-ns-resize rounded-t-md flex items-center justify-center"
          title="Drag to resize"
        >
          <div className="w-12 h-1 bg-gray-400 rounded-full"></div>
        </div>
      )}

      {/* Textarea */}
      <textarea
        ref={textareaRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder="Transcript will appear here..."
        className={`flex-1 w-full px-3 py-2 bg-gray-800 text-white resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 overflow-y-auto overflow-x-hidden ${
          miniMode ? '' : 'rounded-b-md'
        }`}
        style={{
          minHeight: `${floatingTextarea.minRows * 24}px`,
          whiteSpace: 'pre-wrap',
          wordWrap: 'break-word',
        }}
      />

      {/* Control buttons (mini-mode only) */}
      {miniMode && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-gray-900 border-t border-gray-700">
          {/* Restore button (left) */}
          <button
            onClick={onRestoreMiniMode}
            className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300 rounded transition-colors flex items-center gap-1"
            title="Restore to normal mode"
          >
            <RestoreIcon />
            Restore
          </button>

          {/* Start/Stop button (right) */}
          <button
            onClick={onStartStop}
            className={`px-4 py-2 text-sm font-semibold rounded transition-colors flex items-center gap-2 ${
              isRecording
                ? 'bg-red-600 hover:bg-red-500 text-white'
                : 'bg-green-600 hover:bg-green-500 text-white'
            }`}
            title={isRecording ? 'Stop recording' : 'Start recording'}
          >
            {isRecording ? (
              <>
                <StopIcon />
                Stop
              </>
            ) : (
              <>
                <RecordIcon />
                Record
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

