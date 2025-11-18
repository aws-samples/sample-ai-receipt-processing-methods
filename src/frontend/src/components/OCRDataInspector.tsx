import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Eye, Code, Sparkles } from 'lucide-react';
import { getOcrMethodDisplayName, getOcrMethodColor } from '../utils/ocrMethodLabels';

interface OCRMetadata {
  method: string;
  model?: string;
  processingTime: number;
  confidence: number;
  rawDetectedFields: {
    fieldsWeUse: Record<string, any>;
    otherDetectedFields: Record<string, any>;
  };
  parsedData: Record<string, any>;
  timestamp: string;
}

interface OCRDataInspectorProps {
  ocrMetadata?: OCRMetadata;
  className?: string;
}

const OCRDataInspector: React.FC<OCRDataInspectorProps> = ({ ocrMetadata, className = '' }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  if (!ocrMetadata) {
    return null;
  }



  // Define field order for consistent display (only fields we use in expense submission)
  const fieldOrder = [
    'vendorName',
    'totalAmount',
    'receiptDate',
    'currency',
    'title',
    'category',
    'description',
    'confidence'
  ];

  const getSortedFields = (fields: Record<string, any>): [string, any][] => {
    const entries = Object.entries(fields);
    return entries.sort((a, b) => {
      const indexA = fieldOrder.indexOf(a[0]);
      const indexB = fieldOrder.indexOf(b[0]);
      
      // If both are in the order list, sort by their position
      if (indexA !== -1 && indexB !== -1) {
        return indexA - indexB;
      }
      // If only A is in the list, it comes first
      if (indexA !== -1) return -1;
      // If only B is in the list, it comes first
      if (indexB !== -1) return 1;
      // Otherwise, maintain original order
      return 0;
    });
  };

  const renderFieldValue = (value: any): string => {
    if (value === null || value === undefined) return 'null';
    if (typeof value === 'object') {
      // Format objects more nicely
      const str = JSON.stringify(value);
      // Truncate very long values
      return str.length > 100 ? str.substring(0, 100) + '...' : str;
    }
    const str = String(value);
    // Truncate very long strings
    return str.length > 150 ? str.substring(0, 150) + '...' : str;
  };

  const renderParsedFieldInline = (key: string, value: any) => {
    if (value === null || value === undefined || value === 'None (no parsing applied)') {
      return (
        <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg h-full flex items-center">
          <span className="text-gray-500 dark:text-gray-500 text-sm italic">not available</span>
        </div>
      );
    }

    if (typeof value === 'object' && value.value !== undefined) {
      // Has source mapping
      return (
        <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg space-y-1">
          <div className="flex justify-between items-start gap-3">
            <span className="text-gray-700 dark:text-gray-300 text-sm font-medium flex-shrink-0">{key}</span>
            <span className="text-green-600 dark:text-green-400 text-sm font-mono text-right break-all min-w-0">{renderFieldValue(value.value)}</span>
          </div>
          <div className="flex items-center flex-wrap gap-2 text-xs">
            <span className="text-gray-500 dark:text-gray-500">from:</span>
            <span className="text-blue-600 dark:text-blue-400 font-mono break-all min-w-0">{value.from}</span>
            {value.parser && (
              <>
                <span className="text-gray-400 dark:text-gray-600">•</span>
                <span className="text-purple-600 dark:text-purple-400">[{value.parser}]</span>
              </>
            )}
          </div>
        </div>
      );
    }

    // Simple value
    return (
      <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg h-full flex items-center justify-between">
        <span className="text-gray-700 dark:text-gray-300 text-sm font-medium flex-shrink-0">{key}</span>
        <span className="text-green-600 dark:text-green-400 text-sm font-mono break-all min-w-0">{renderFieldValue(value)}</span>
      </div>
    );
  };

  return (
    <div className={`bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 overflow-hidden ${className}`}>
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-6 py-4 flex items-center justify-between hover:bg-gray-100/50 dark:hover:bg-gray-700/50 transition-colors"
      >
        <div className="flex items-center space-x-3">
          <div className={`p-2 rounded-lg bg-gradient-to-br ${getOcrMethodColor(ocrMetadata.method)}`}>
            <Eye size={20} className="text-white" />
          </div>
          <div className="text-left">
            <h3 className="text-gray-900 dark:text-white font-semibold">OCR Insights</h3>
            <p className="text-gray-600 dark:text-gray-400 text-sm">
              Processed with {getOcrMethodDisplayName(ocrMetadata.method, ocrMetadata.model)} • {ocrMetadata.processingTime}s • {ocrMetadata.confidence}% confidence
            </p>
          </div>
        </div>
        {isExpanded ? (
          <ChevronUp size={20} className="text-gray-600 dark:text-gray-400" />
        ) : (
          <ChevronDown size={20} className="text-gray-600 dark:text-gray-400" />
        )}
      </button>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="px-6 pb-6 space-y-6">
          {/* Table-like Layout for Perfect Alignment */}
          <div className="space-y-4">
            {/* Headers */}
            <div className="grid grid-cols-2 gap-6">
              <div className="flex items-center space-x-2">
                <Code size={18} className="text-gray-600 dark:text-gray-400" />
                <h4 className="text-gray-900 dark:text-white font-semibold">Raw Detected Fields</h4>
              </div>
              <div className="flex items-center space-x-2">
                <Sparkles size={18} className="text-purple-500 dark:text-purple-400" />
                <h4 className="text-gray-900 dark:text-white font-semibold">Parsed & Mapped Data</h4>
              </div>
            </div>

            {/* Fields We Use - Aligned Rows */}
            <div className="space-y-2">
              <div className="flex items-center space-x-2 mb-2">
                <span className="text-green-500 dark:text-green-400 text-sm">🎯</span>
                <span className="text-gray-700 dark:text-gray-300 text-sm font-semibold">Fields We Use</span>
              </div>
              
              {/* Always show core fields in order, even if not detected */}
              {['vendorName', 'totalAmount', 'receiptDate', 'currency', 'title', 'category', 'description'].map((key) => {
                const rawValue = ocrMetadata.rawDetectedFields.fieldsWeUse[key];
                const parsedValue = ocrMetadata.parsedData[key];
                return (
                  <div key={key} className="grid grid-cols-2 gap-6">
                    {/* Left: Raw Field */}
                    <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/50 rounded-lg overflow-hidden">
                      <div className="flex justify-between items-start gap-3">
                        <span className="text-gray-600 dark:text-gray-400 text-sm font-mono flex-shrink-0">{key}</span>
                        <span className="text-gray-900 dark:text-gray-300 text-sm font-mono text-right break-all min-w-0">
                          {renderFieldValue(rawValue)}
                        </span>
                      </div>
                    </div>
                    
                    {/* Right: Parsed Field - Always show field name */}
                    <div className="overflow-hidden">
                      {parsedValue === null || parsedValue === undefined || parsedValue === 'None (no parsing applied)' ? (
                        <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg h-full">
                          <div className="flex justify-between items-center gap-3">
                            <span className="text-gray-700 dark:text-gray-300 text-sm font-medium flex-shrink-0">{key}</span>
                            <span className="text-gray-500 dark:text-gray-500 text-sm italic">not available</span>
                          </div>
                        </div>
                      ) : typeof parsedValue === 'object' && parsedValue.value !== undefined ? (
                        <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg space-y-1">
                          <div className="flex justify-between items-start gap-3">
                            <span className="text-gray-700 dark:text-gray-300 text-sm font-medium flex-shrink-0">{key}</span>
                            <span className="text-green-600 dark:text-green-400 text-sm font-mono text-right break-all min-w-0">{renderFieldValue(parsedValue.value)}</span>
                          </div>
                          <div className="flex items-center flex-wrap gap-2 text-xs">
                            <span className="text-gray-500 dark:text-gray-500">from:</span>
                            <span className="text-blue-600 dark:text-blue-400 font-mono break-all min-w-0">{parsedValue.from}</span>
                            {parsedValue.parser && (
                              <>
                                <span className="text-gray-400 dark:text-gray-600">•</span>
                                <span className="text-purple-600 dark:text-purple-400">[{parsedValue.parser}]</span>
                              </>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="py-2 px-3 bg-gray-100 dark:bg-gray-800/30 rounded-lg h-full">
                          <div className="flex justify-between items-center gap-3">
                            <span className="text-gray-700 dark:text-gray-300 text-sm font-medium flex-shrink-0">{key}</span>
                            <span className="text-green-600 dark:text-green-400 text-sm font-mono break-all min-w-0">{renderFieldValue(parsedValue)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Other Detected Fields */}
            {(() => {
              // Collect all other fields including taxAmount from fieldsWeUse
              const otherFields: Record<string, any> = {};
              
              // Add taxAmount if it exists in fieldsWeUse
              if (ocrMetadata.rawDetectedFields.fieldsWeUse.taxAmount !== undefined) {
                otherFields.taxAmount = ocrMetadata.rawDetectedFields.fieldsWeUse.taxAmount;
              }
              
              // Add all other detected fields
              Object.entries(ocrMetadata.rawDetectedFields.otherDetectedFields)
                .filter(([key]) => key !== 'lineItems' && key !== 'LINE_ITEMS')
                .forEach(([key, value]) => {
                  otherFields[key] = value;
                });
              
              return Object.keys(otherFields).length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 mb-2">
                    <span className="text-gray-400 text-sm">📦</span>
                    <span className="text-gray-700 dark:text-gray-300 text-sm font-semibold">Other Detected Fields</span>
                  </div>
                  <div className="grid grid-cols-2 gap-6">
                    <div className="space-y-2">
                      {Object.entries(otherFields).map(([key, value]) => (
                        <div key={key} className="py-2 px-3 bg-gray-100 dark:bg-gray-800/50 rounded-lg overflow-hidden">
                          <div className="flex justify-between items-start gap-3">
                            <span className="text-gray-500 dark:text-gray-500 text-sm font-mono flex-shrink-0">{key}</span>
                            <span className="text-gray-600 dark:text-gray-400 text-sm font-mono text-right break-all min-w-0">
                              {renderFieldValue(value)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-gray-500 dark:text-gray-500 text-sm italic flex items-center">
                      (Not mapped to expense fields)
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};

export default OCRDataInspector;
