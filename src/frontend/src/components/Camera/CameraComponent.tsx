import React, { useRef, useCallback, useState, useEffect } from 'react';
import { X, RotateCcw, Zap, ZapOff } from 'lucide-react';

interface CameraComponentProps {
  onCapture: (imageData: string) => void;
  onClose: () => void;
}

const CameraComponent: React.FC<CameraComponentProps> = ({ onCapture, onClose }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  // Initialize camera stream
  const initCamera = useCallback(async () => {
    try {
      setError(null);
      setIsReady(false);

      // Stop existing stream if any
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }

      // Request camera with high quality settings
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: facingMode,
          width: { ideal: 4096 }, // Request 4K if available
          height: { ideal: 2160 },
          aspectRatio: { ideal: 16/9 }
        },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play();
          setIsReady(true);
        };
      }
    } catch (err) {
      console.error('Camera initialization error:', err);
      setError(err instanceof Error ? err.message : 'Failed to access camera');
    }
  }, [facingMode]);

  // Handle viewport dimensions for mobile
  useEffect(() => {
    const updateDimensions = () => {
      setDimensions({
        width: window.innerWidth,
        height: window.innerHeight
      });
    };

    updateDimensions();
    window.addEventListener('resize', updateDimensions);
    window.addEventListener('orientationchange', updateDimensions);

    // Prevent body scroll when camera is active
    document.body.classList.add('camera-active');

    return () => {
      window.removeEventListener('resize', updateDimensions);
      window.removeEventListener('orientationchange', updateDimensions);
      document.body.classList.remove('camera-active');
    };
  }, []);

  // Initialize camera on mount and when facingMode changes
  useEffect(() => {
    initCamera();

    return () => {
      // Cleanup: stop all tracks when component unmounts
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [initCamera]);

  const handleCapture = useCallback(() => {
    if (!videoRef.current || !canvasRef.current || !isReady) {
      console.error('Camera not ready for capture');
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');

    if (!context) {
      console.error('Could not get canvas context');
      return;
    }

    // Set canvas size to match video dimensions (actual resolution)
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    // Draw current video frame to canvas
    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Convert to JPEG with high quality (0.90)
    // Balanced for excellent OCR quality while staying under Bedrock's 5MB limit
    const imageData = canvas.toDataURL('image/jpeg', 0.90);
    
    console.log('📸 Captured image:', {
      resolution: `${canvas.width}x${canvas.height}`,
      quality: '0.90 (high quality, optimized for OCR)',
      size: `${(imageData.length / 1024 / 1024).toFixed(2)} MB`
    });

    onCapture(imageData);
  }, [onCapture, isReady]);

  const toggleCamera = useCallback(() => {
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user');
  }, []);

  const toggleFlash = useCallback(() => {
    setFlashEnabled(prev => !prev);
    
    // Apply flash/torch if supported
    if (streamRef.current) {
      const videoTrack = streamRef.current.getVideoTracks()[0];
      const capabilities = videoTrack.getCapabilities?.() as any;
      
      if (capabilities?.torch) {
        videoTrack.applyConstraints({
          // @ts-ignore - torch is not in standard types yet
          advanced: [{ torch: !flashEnabled }]
        }).catch(err => console.warn('Torch not supported:', err));
      }
    }
  }, [flashEnabled]);

  return (
    <div className="fixed inset-0 z-50 bg-black">
      <div className="relative w-full h-full overflow-hidden">
        {/* Native video element for camera stream */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover"
        />
        
        {/* Hidden canvas for capturing high-quality images */}
        <canvas ref={canvasRef} className="hidden" />
        
        {/* Error message */}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-80 z-30">
            <div className="text-center px-6">
              <p className="text-white text-lg mb-4">Camera Error</p>
              <p className="text-gray-300 text-sm mb-4">{error}</p>
              <button
                onClick={onClose}
                className="px-6 py-2 bg-white text-black rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        )}
        
        {/* Camera overlay with viewfinder */}
        <div className="absolute inset-0 z-10 pointer-events-none">
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="relative w-4/5 h-3/5 border-2 border-white rounded-lg">
              {/* Corner indicators */}
              <div className="absolute -top-1 -left-1 w-6 h-6 border-t-2 border-l-2 border-white"></div>
              <div className="absolute -top-1 -right-1 w-6 h-6 border-t-2 border-r-2 border-white"></div>
              <div className="absolute -bottom-1 -left-1 w-6 h-6 border-b-2 border-l-2 border-white"></div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 border-b-2 border-r-2 border-white"></div>
            </div>
          </div>
          
          {/* Dark overlay around viewfinder */}
          <div className="absolute inset-0 bg-black bg-opacity-30"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-4/5 h-3/5 bg-transparent border-2 border-white rounded-lg shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]"></div>
          </div>
          
          {/* Instructions */}
          <div className="absolute top-4 left-4 right-4 text-center" style={{ paddingTop: 'env(safe-area-inset-top, 1rem)' }}>
            <p className="text-white text-sm bg-black bg-opacity-60 rounded-lg px-3 py-2 mx-auto max-w-xs">
              Position the receipt within the frame and tap capture
            </p>
          </div>
        </div>
        
        {/* Camera controls */}
        <div className="absolute top-4 left-4 right-4 flex justify-between items-center z-20" style={{ paddingTop: 'env(safe-area-inset-top, 1rem)' }}>
          <button
            onClick={onClose}
            className="p-3 bg-black bg-opacity-60 rounded-full text-white touch-manipulation"
          >
            <X size={24} />
          </button>
          
          <div className="flex space-x-2">
            <button
              onClick={toggleFlash}
              className={`p-3 rounded-full text-white touch-manipulation ${
                flashEnabled ? 'bg-yellow-500' : 'bg-black bg-opacity-60'
              }`}
            >
              {flashEnabled ? <Zap size={20} /> : <ZapOff size={20} />}
            </button>
            
            <button
              onClick={toggleCamera}
              className="p-3 bg-black bg-opacity-60 rounded-full text-white touch-manipulation"
            >
              <RotateCcw size={20} />
            </button>
          </div>
        </div>
        
        {/* Capture button */}
        <div className="absolute left-1/2 transform -translate-x-1/2 z-20" style={{ bottom: 'env(safe-area-inset-bottom, 2rem)', paddingBottom: '2rem' }}>
          <button
            onClick={handleCapture}
            disabled={!isReady}
            className={`w-16 h-16 bg-white rounded-full border-4 border-gray-300 flex items-center justify-center shadow-lg active:scale-95 transition-transform touch-manipulation ${
              !isReady ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            <div className="w-12 h-12 bg-white rounded-full border-2 border-gray-400"></div>
          </button>
        </div>
        
        {/* Loading indicator */}
        {!isReady && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-50 z-30">
            <div className="text-white text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4"></div>
              <p>Initializing camera...</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CameraComponent;