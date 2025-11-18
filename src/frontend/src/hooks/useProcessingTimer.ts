import { useState, useEffect, useRef } from 'react';

interface ProcessingTimerResult {
  startTime: number | null;
  elapsedTime: number;
  formattedTime: string;
  startTimer: () => void;
  stopTimer: () => number; // Returns final elapsed time in seconds
  resetTimer: () => void;
  isRunning: boolean;
}

export const useProcessingTimer = (): ProcessingTimerResult => {
  const [startTime, setStartTime] = useState<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const startTimer = () => {
    const now = Date.now();
    setStartTime(now);
    setIsRunning(true);
    setElapsedTime(0);
  };

  const stopTimer = (): number => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsRunning(false);
    
    if (startTime) {
      const finalElapsed = Math.round(((Date.now() - startTime) / 1000) * 10) / 10; // Round to 1 decimal place
      setElapsedTime(finalElapsed);
      // Return at least 0.1 seconds if processing was very fast, or null if invalid
      return finalElapsed > 0 ? finalElapsed : 0.1;
    }
    return 0; // Return 0 if no valid start time
  };

  const resetTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setStartTime(null);
    setElapsedTime(0);
    setIsRunning(false);
  };

  const formatTime = (seconds: number): string => {
    if (seconds < 60) {
      return `${seconds} second${seconds !== 1 ? 's' : ''}`;
    } else {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = Math.round((seconds % 60) * 10) / 10; // Keep 1 decimal place
      if (remainingSeconds === 0) {
        return `${minutes} minute${minutes !== 1 ? 's' : ''}`;
      }
      return `${minutes} minute${minutes !== 1 ? 's' : ''} ${remainingSeconds} second${remainingSeconds !== 1 ? 's' : ''}`;
    }
  };

  // Update elapsed time every 100ms when running for smoother updates
  useEffect(() => {
    if (isRunning && startTime) {
      intervalRef.current = setInterval(() => {
        const now = Date.now();
        const elapsed = Math.round(((now - startTime) / 1000) * 10) / 10; // Round to 1 decimal place
        setElapsedTime(elapsed);
      }, 100); // Update every 100ms for smoother display
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRunning, startTime]);

  return {
    startTime,
    elapsedTime,
    formattedTime: formatTime(elapsedTime),
    startTimer,
    stopTimer,
    resetTimer,
    isRunning
  };
};