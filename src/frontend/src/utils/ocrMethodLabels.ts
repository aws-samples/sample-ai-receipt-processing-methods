/**
 * Shared utility for OCR method display names
 * Provides consistent labeling across the application
 */

export const getLlmModelDisplayName = (llmModel: string): string => {
  if (!llmModel) return 'Vision LLM';
  
  if (llmModel.includes('claude-opus-4-1')) {
    return 'Claude Opus 4.1';
  } else if (llmModel.includes('claude-3-7-sonnet')) {
    return 'Claude 3.7 Sonnet';
  } else if (llmModel.includes('claude-3-5-sonnet-20241022')) {
    return 'Claude 3.5 Sonnet v2';
  } else if (llmModel.includes('claude-3-5-sonnet-20240620')) {
    return 'Claude 3.5 Sonnet v1';
  } else if (llmModel.includes('claude-3-haiku')) {
    return 'Claude 3 Haiku';
  } else if (llmModel.includes('nova-premier')) {
    return 'Amazon Nova Premier';
  } else if (llmModel.includes('nova-pro')) {
    return 'Amazon Nova Pro';
  } else if (llmModel.includes('nova-lite')) {
    return 'Amazon Nova Lite';
  } else if (llmModel.includes('llama3-2-11b')) {
    return 'Llama 3.2 11B Vision';
  } else if (llmModel.includes('llama3-2-90b')) {
    return 'Llama 3.2 90B Vision';
  } else if (llmModel) {
    return `LLM (${llmModel.split('.')[1] || llmModel})`;
  }
  return 'Vision LLM';
};

export const getOcrMethodDisplayName = (ocrMethod: string, llmModel?: string): string => {
  switch (ocrMethod) {
    case 'textract-expense':
      return 'Amazon Textract (Expense)';
    case 'textract-document':
      return 'Amazon Textract (Document)';
    case 'bedrock-data-automation':
      return 'Amazon Bedrock Data Automation';
    case 'llm':
    case 'vision-llm':
      return getLlmModelDisplayName(llmModel || '');
    default:
      return ocrMethod;
  }
};

export const getOcrMethodColor = (method: string): string => {
  const colors: Record<string, string> = {
    'textract-expense': 'from-blue-500 to-blue-600',
    'textract-document': 'from-indigo-500 to-indigo-600',
    'bedrock-data-automation': 'from-purple-500 to-purple-600',
    'llm': 'from-pink-500 to-pink-600',
    'vision-llm': 'from-pink-500 to-pink-600'
  };
  return colors[method] || 'from-gray-500 to-gray-600';
};
