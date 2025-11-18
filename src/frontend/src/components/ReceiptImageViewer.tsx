import React, { useState, useRef, useCallback, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, Download, Maximize2 } from 'lucide-react';

interface ReceiptImageViewerProps {
  imageUrl: string;
  alt?: string;
  onClose: () => void;
  className?: string;
}

export const ReceiptImageViewer: React.FC<ReceiptImageViewerProps> = ({
  imageUrl,
  alt = 'Receipt',
  onClose,
  className = ''
}) => {
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  // Detect if the URL is a PDF
  const isPDF = imageUrl.toLowerCase().includes('.pdf') || imageUrl.toLowerCase().includes('application/pdf');

  // Zoom functions
  const zoomIn = useCallback(() => {
    setScale(prev => Math.min(prev * 1.2, 5));
  }, []);

  const zoomOut = useCallback(() => {
    setScale(prev => Math.max(prev / 1.2, 0.1));
  }, []);

  const resetZoom = useCallback(() => {
    setScale(1);
    setPosition({ x: 0, y: 0 });
    setRotation(0);
  }, []);

  // Rotation function
  const rotate = useCallback(() => {
    setRotation(prev => (prev + 90) % 360);
  }, []);

  // Fullscreen toggle
  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement && containerRef.current) {
      containerRef.current.requestFullscreen();
      setIsFullscreen(true);
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  }, []);

  // Download function
  const downloadImage = useCallback(() => {
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = `receipt-${Date.now()}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, [imageUrl]);

  // Mouse drag handlers
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (scale > 1) {
      setIsDragging(true);
      setDragStart({
        x: e.clientX - position.x,
        y: e.clientY - position.y
      });
    }
  }, [scale, position]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isDragging && scale > 1) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  }, [isDragging, dragStart, scale]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Touch handlers for mobile
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 1 && scale > 1) {
      const touch = e.touches[0];
      setIsDragging(true);
      setDragStart({
        x: touch.clientX - position.x,
        y: touch.clientY - position.y
      });
    }
  }, [scale, position]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (isDragging && e.touches.length === 1 && scale > 1) {
      e.preventDefault();
      const touch = e.touches[0];
      setPosition({
        x: touch.clientX - dragStart.x,
        y: touch.clientY - dragStart.y
      });
    }
  }, [isDragging, dragStart, scale]);

  // Wheel zoom
  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      zoomIn();
    } else {
      zoomOut();
    }
  }, [zoomIn, zoomOut]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          onClose();
          break;
        case '+':
        case '=':
          e.preventDefault();
          zoomIn();
          break;
        case '-':
          e.preventDefault();
          zoomOut();
          break;
        case '0':
          e.preventDefault();
          resetZoom();
          break;
        case 'r':
        case 'R':
          e.preventDefault();
          rotate();
          break;
        case 'f':
        case 'F':
          e.preventDefault();
          toggleFullscreen();
          break;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose, zoomIn, zoomOut, resetZoom, rotate, toggleFullscreen]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 z-50 bg-black bg-opacity-90 flex flex-col ${className}`}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {/* Header with controls */}
      <div className="flex items-center justify-between p-4 bg-black bg-opacity-50 text-white">
        <div className="flex items-center space-x-2">
          <h3 className="text-lg font-semibold">{alt}</h3>
          <span className="text-sm opacity-75">
            {Math.round(scale * 100)}% • {rotation}°
          </span>
        </div>
        
        <div className="flex items-center space-x-2">
          {/* Zoom controls */}
          <button
            onClick={zoomOut}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Zoom Out (-)"
          >
            <ZoomOut size={20} />
          </button>
          
          <button
            onClick={resetZoom}
            className="px-3 py-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors text-sm"
            title="Reset Zoom (0)"
          >
            {Math.round(scale * 100)}%
          </button>
          
          <button
            onClick={zoomIn}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Zoom In (+)"
          >
            <ZoomIn size={20} />
          </button>

          {/* Rotate */}
          <button
            onClick={rotate}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Rotate (R)"
          >
            <RotateCw size={20} />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Fullscreen (F)"
          >
            <Maximize2 size={20} />
          </button>

          {/* Download */}
          <button
            onClick={downloadImage}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Download"
          >
            <Download size={20} />
          </button>

          {/* Close */}
          <button
            onClick={onClose}
            className="p-2 hover:bg-white hover:bg-opacity-20 rounded-lg transition-colors"
            title="Close (Esc)"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      {/* Image container with scrollbars */}
      <div 
        className="flex-1 overflow-auto"
        onWheel={handleWheel}
      >
        <div 
          className="min-h-full flex items-center justify-center p-4"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={() => setIsDragging(false)}
          style={{
            cursor: scale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default'
          }}
        >
          {isPDF ? (
            <iframe
              src={imageUrl}
              className="w-full h-full min-h-[80vh] border-0"
              title={alt}
              style={{
                transform: `scale(${scale})`,
                transformOrigin: 'center center',
                transition: 'transform 0.2s ease-out'
              }}
            />
          ) : (
            <img
              ref={imageRef}
              src={imageUrl}
              alt={alt}
              className="max-w-none select-none"
              style={{
                transform: `scale(${scale}) rotate(${rotation}deg) translate(${position.x}px, ${position.y}px)`,
                transformOrigin: 'center center',
                transition: isDragging ? 'none' : 'transform 0.2s ease-out'
              }}
              draggable={false}
            />
          )}
        </div>
      </div>

      {/* Footer with instructions */}
      <div className="p-2 bg-black bg-opacity-50 text-white text-center text-sm opacity-75">
        <div className="flex flex-wrap justify-center gap-4">
          <span>Scroll to zoom</span>
          <span>Drag to pan</span>
          <span>+ / - to zoom</span>
          <span>R to rotate</span>
          <span>F for fullscreen</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};

// Simple preview component for inline display
interface ReceiptImagePreviewProps {
  imageUrl: string;
  alt?: string;
  className?: string;
  onClick?: () => void;
}

export const ReceiptImagePreview: React.FC<ReceiptImagePreviewProps> = ({
  imageUrl,
  alt = 'Receipt',
  className = '',
  onClick
}) => {
  const [showViewer, setShowViewer] = useState(false);
  
  // Detect if the URL is a PDF
  const isPDF = imageUrl.toLowerCase().includes('.pdf') || imageUrl.toLowerCase().includes('application/pdf');

  const handleClick = () => {
    if (onClick) {
      onClick();
    } else {
      setShowViewer(true);
    }
  };

  return (
    <>
      <div className={`relative overflow-hidden rounded-xl ${className}`}>
        {isPDF ? (
          <div className="w-full h-full flex items-center justify-center bg-gray-100 cursor-pointer hover:bg-gray-200 transition-colors duration-200" onClick={handleClick}>
            <div className="text-center p-8">
              <div className="text-4xl mb-4">📄</div>
              <div className="text-lg font-medium text-gray-700">PDF Receipt</div>
              <div className="text-sm text-gray-500 mt-2">Click to view</div>
            </div>
          </div>
        ) : (
          <img
            src={imageUrl}
            alt={alt}
            className="w-full h-full object-contain cursor-pointer hover:scale-105 transition-transform duration-200"
            onClick={handleClick}
          />
        )}
        <div className="absolute bottom-2 right-2 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded">
          Click to {isPDF ? 'view' : 'enlarge'}
        </div>
      </div>

      {showViewer && (
        <ReceiptImageViewer
          imageUrl={imageUrl}
          alt={alt}
          onClose={() => setShowViewer(false)}
        />
      )}
    </>
  );
};