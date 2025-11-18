/**
 * PDF to Image Conversion Utility
 * Converts single-page PDFs to JPEG images using PDF.js
 */

import * as pdfjsLib from 'pdfjs-dist';

// Set up PDF.js worker - use local worker from public directory
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

export interface ConversionResult {
  success: boolean;
  imageBlob?: Blob;
  error?: string;
  originalFileName?: string;
  convertedFileName?: string;
}

/**
 * Convert PDF file to JPEG image
 * @param file PDF file to convert
 * @param quality JPEG quality (0.1 to 1.0, default 0.9)
 * @returns Promise with conversion result
 */
export async function convertPdfToImage(
  file: File, 
  quality: number = 0.9
): Promise<ConversionResult> {
  try {
    console.log(`🔄 Converting PDF to image: ${file.name}`);
    
    // Read PDF file as array buffer
    const arrayBuffer = await file.arrayBuffer();
    
    // Load PDF document
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    
    console.log(`📄 PDF loaded: ${pdf.numPages} pages`);
    
    // Get first page (receipts are typically single page)
    const page = await pdf.getPage(1);
    
    // Set up canvas for rendering
    const scale = 2.0; // Higher scale for better quality
    const viewport = page.getViewport({ scale });
    
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    
    if (!context) {
      throw new Error('Could not get canvas 2D context');
    }
    
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    
    // Render PDF page to canvas
    const renderContext = {
      canvasContext: context,
      viewport: viewport,
    };
    
    await page.render(renderContext).promise;
    
    console.log(`🎨 PDF rendered to canvas: ${canvas.width}x${canvas.height}`);
    
    // Convert canvas to JPEG blob
    const imageBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Failed to convert canvas to blob'));
          }
        },
        'image/jpeg',
        quality
      );
    });
    
    // Generate new filename
    const originalName = file.name.replace(/\.pdf$/i, '');
    const convertedFileName = `${originalName}_converted.jpg`;
    
    console.log(`✅ PDF converted successfully: ${imageBlob.size} bytes`);
    
    return {
      success: true,
      imageBlob,
      originalFileName: file.name,
      convertedFileName,
    };
    
  } catch (error) {
    console.error('❌ PDF conversion failed:', error);
    
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown conversion error',
      originalFileName: file.name,
    };
  }
}

/**
 * Check if file is a PDF
 */
export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

/**
 * Check if file is an image
 */
export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/');
}

/**
 * Get file type description for user display
 */
export function getFileTypeDescription(file: File): string {
  if (isPdfFile(file)) {
    return 'PDF Document';
  } else if (isImageFile(file)) {
    return 'Image';
  } else {
    return 'Unknown';
  }
}