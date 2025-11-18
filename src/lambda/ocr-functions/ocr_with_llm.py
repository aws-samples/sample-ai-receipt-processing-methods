"""
Receipt OCR Processing Lambda - Vision LLM
Direct image analysis with vision models (Claude, Nova) via Bedrock
Extracts structured data + AI-generated titles, categories, descriptions
"""
import json
import boto3
import base64
import os
import time
from typing import Dict, Any, Optional

# Import shared utilities
from data_validator import validate_receipt_data

# Initialize AWS clients
s3_client = boto3.client('s3')
bedrock_runtime = boto3.client('bedrock-runtime')

def ocr_with_llm(event, context):
    """Main Lambda handler for OCR processing using Vision LLM"""
    try:
        s3_bucket = event['bucket']
        s3_key = event['key']
        receipt_id = event.get('receiptId') or extract_receipt_id(s3_key)
        llm_model = event.get('llmModel', 'anthropic.claude-3-haiku-20240307-v1:0')
        
        print(f"🚀 LLM OCR: {receipt_id} | Model: {llm_model}")
        
        if not receipt_id:
            raise ValueError("Could not extract receipt ID from S3 key")
        
        # Process with Vision LLM
        extracted_data = process_with_vision_llm(s3_bucket, s3_key, llm_model)
        
        # Build OCR metadata
        from ocr_metadata_builder import build_ocr_metadata
        ocr_metadata = build_ocr_metadata(
            method='vision-llm',
            processing_time=extracted_data.pop('_processingTime', 0),
            confidence=extracted_data.get('confidence', 0),
            raw_fields_used=extracted_data.pop('_usedFields', {}),
            raw_fields_other=extracted_data.pop('_otherFields', {}),
            parsed_data=extracted_data.pop('_parsedOutput', {}),
            model=llm_model
        )
        
        extracted_data['_ocrMetadata'] = ocr_metadata
        
        print(f"✅ LLM Complete: {receipt_id}")
        
        return {
            'method': 'llm',
            'model': llm_model,
            'extractedData': extracted_data,
            'success': True
        }
        
    except Exception as e:
        print(f"❌ LLM Error: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

def process_with_vision_llm(bucket: str, key: str, model_id: str) -> Dict[str, Any]:
    """Process document image with Vision LLM"""
    start_time = time.time()
    
    try:
        # Get image and call LLM
        image_data = get_image_from_s3(bucket, key)
        llm_response, raw_fields_data = call_vision_llm_for_receipt_extraction(image_data, model_id)
        
        # Parse response
        extracted_data = parse_llm_response(llm_response, raw_fields_data, start_time)
        extracted_data['method'] = 'vision-llm'
        extracted_data['model'] = model_id
        
        return extracted_data
        
    except Exception as e:
        print(f"❌ LLM processing failed: {str(e)}")
        raise

def get_image_from_s3(bucket: str, key: str) -> str:
    """Download image from S3 and encode as base64"""
    try:
        response = s3_client.get_object(Bucket=bucket, Key=key)
        image_bytes = response['Body'].read()
        return base64.b64encode(image_bytes).decode('utf-8')
    except Exception as e:
        print(f"❌ S3 download failed: {str(e)}")
        raise

def call_vision_llm_for_receipt_extraction(image_base64: str, model_id: str) -> str:
    """Call Vision LLM to extract structured data directly from receipt image
    
    Supported models:
    - anthropic.claude-opus-4-1-20250805-v1:0
    - anthropic.claude-3-7-sonnet-20250219-v1:0
    - anthropic.claude-3-5-sonnet-20241022-v2:0
    - anthropic.claude-3-haiku-20240307-v1:0
    - amazon.nova-premier-v1:0
    - amazon.nova-pro-v1:0
    - amazon.nova-lite-v1:0
    """
    
    # Map models to system-defined inference profile IDs
    # Nova models from environment variables
    inference_profile_mapping = {
        'amazon.nova-premier-v1:0': os.environ.get('NOVA_PREMIERE_PROFILE_ID'),
        'amazon.nova-pro-v1:0': os.environ.get('NOVA_PRO_PROFILE_ID'),
        'amazon.nova-lite-v1:0': os.environ.get('NOVA_LITE_PROFILE_ID'),
        # Anthropic Claude models - system-defined inference profiles
        'anthropic.claude-opus-4-1-20250805-v1:0': 'us.anthropic.claude-opus-4-1-20250805-v1:0',
        'anthropic.claude-3-7-sonnet-20250219-v1:0': 'us.anthropic.claude-3-7-sonnet-20250219-v1:0',
        'anthropic.claude-3-5-sonnet-20241022-v2:0': 'us.anthropic.claude-3-5-sonnet-20241022-v2:0',
        'anthropic.claude-3-haiku-20240307-v1:0': 'us.anthropic.claude-3-haiku-20240307-v1:0',
        'anthropic.claude-3-opus-20240229-v1:0': 'us.anthropic.claude-3-opus-20240229-v1:0'
    }
    
    # Use system-defined inference profile ID if available
    actual_model_id = model_id
    if model_id in inference_profile_mapping and inference_profile_mapping[model_id]:
        actual_model_id = inference_profile_mapping[model_id]
    
    # Prompt for receipt analysis
    prompt = """Analyze this receipt image and extract data as JSON. Return ONLY the JSON object:
{
    "vendorName": "merchant name",
    "totalAmount": numeric_total,
    "receiptDate": "YYYY-MM-DD (identify the date of the expense from the receipt)",
    "currency": "3-letter ISO code (USD/EUR/GBP/NOK/SEK/etc)",
    "title": "descriptive expense title",
    "category": "Transportation/Accommodation/Snacks and Meals/Other",
    "description": "concise 1-sentence summary",
    "confidence": 0-100,
    "additionalInfo": {"address": "", "phone": "", "paymentMethod": "", "merchantType": ""}
}

Important for title field:
- Create a descriptive, natural title (4-6 words)
- Include context about the service/purpose when visible
- Examples: "Uber Ride to Airport", "Lunch at Starbucks", "Hotel Stay in Paris", "Gas Station Fill-up"
- Be specific but concise - add destination/purpose if clear from receipt

Important for description field:
- Keep it concise and business-appropriate (1 sentence, ~15-20 words max)
- Focus on: what service/item, location context if relevant, and amount
- Example: "This Uber ride from central Madrid to the airport on September 13, 2025 cost 32.50 euros."
- Avoid including: driver names, full street addresses, phone numbers, or excessive detail
- Be natural and conversational, not overly formal

Rules: 
- Use null for missing values
- Amounts as numbers only (no currency symbols)
- Date as YYYY-MM-DD format - carefully read the date from the receipt (look for transaction date, purchase date, or receipt date)
- Currency MUST be 3-letter ISO code (e.g., NOK not kr, SEK not kr, USD not $)
- Be intelligent about categorization"""

    try:
        # Determine image media type (assume JPEG for most receipts)
        media_type = "image/jpeg"
        
        # Prepare request body based on model type
        if model_id.startswith('anthropic.claude'):
            request_body = {
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 2000,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": media_type,
                                    "data": image_base64
                                }
                            },
                            {
                                "type": "text",
                                "text": prompt
                            }
                        ]
                    }
                ]
            }
        elif model_id.startswith('amazon.nova'):
            request_body = {
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "image": {
                                    "format": "jpeg",
                                    "source": {
                                        "bytes": image_base64
                                    }
                                }
                            },
                            {
                                "text": prompt
                            }
                        ]
                    }
                ],
                "inferenceConfig": {
                    "max_new_tokens": 2000,
                    "temperature": 0.1
                }
            }
        else:
            # Default to Claude format for vision models
            request_body = {
                "anthropic_version": "bedrock-2023-05-31",
                "max_tokens": 2000,
                "messages": [
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": media_type,
                                    "data": image_base64
                                }
                            },
                            {
                                "type": "text",
                                "text": prompt
                            }
                        ]
                    }
                ]
            }
        
        response = bedrock_runtime.invoke_model(
            modelId=actual_model_id,
            body=json.dumps(request_body)
        )
        
        response_body = json.loads(response['body'].read())
        
        # Parse response based on model type
        if model_id.startswith('anthropic.claude'):
            llm_text = response_body['content'][0]['text']
        elif model_id.startswith('amazon.nova'):
            llm_text = response_body['output']['message']['content'][0]['text']
        else:
            # Default to Claude format
            llm_text = response_body['content'][0]['text']
        
        # Try to parse the JSON to show raw detected fields
        try:
            # Clean the response
            cleaned_response = llm_text.strip()
            if cleaned_response.startswith('```json'):
                cleaned_response = cleaned_response[7:]
            if cleaned_response.endswith('```'):
                cleaned_response = cleaned_response[:-3]
            cleaned_response = cleaned_response.strip()
            
            # Extract JSON
            import re
            json_match = re.search(r'\{.*\}', cleaned_response, re.DOTALL)
            if json_match:
                json_str = json_match.group(0)
                raw_json = json.loads(json_str)
                
                # Extract fields for metadata
                used_fields = {k: raw_json.get(k) for k in ['vendorName', 'totalAmount', 'receiptDate', 'currency', 'title', 'category', 'description']}
                
                print(f"🎯 LLM Fields: {json.dumps(used_fields, default=str)[:200]}...")
                
                # Other fields
                other_fields = raw_json.get('additionalInfo', {})
                
                return llm_text, {'used_fields': used_fields, 'other_fields': other_fields}
        except Exception as e:
            print(f"⚠️ JSON parse failed: {str(e)}")
        
        return llm_text, {'used_fields': {}, 'other_fields': {}}
        
    except Exception as e:
        error_message = str(e)
        print(f"Vision LLM call failed: {error_message}")
        
        # Provide helpful error messages for common issues
        if "ValidationException" in error_message and "model identifier is invalid" in error_message:
            raise ValueError(f"Invalid model identifier: {model_id}. Please use a valid Bedrock model ID.")
        
        raise e

def parse_llm_response(llm_response: str, raw_fields_data: Dict[str, Any], start_time: float) -> Dict[str, Any]:
    """Parse the Vision LLM response JSON"""
    
    # Extract the raw fields for metadata
    used_fields = raw_fields_data.get('used_fields', {})
    other_fields = raw_fields_data.get('other_fields', {})
    
    try:
        # Clean the response - remove any markdown formatting
        cleaned_response = llm_response.strip()
        if cleaned_response.startswith('```json'):
            cleaned_response = cleaned_response[7:]
        if cleaned_response.endswith('```'):
            cleaned_response = cleaned_response[:-3]
        cleaned_response = cleaned_response.strip()
        
        # Try to extract JSON from the response
        import re
        json_match = re.search(r'\{.*\}', cleaned_response, re.DOTALL)
        if json_match:
            json_str = json_match.group(0)
            parsed_data = json.loads(json_str)
        else:
            # If no JSON found, try parsing the whole response
            parsed_data = json.loads(cleaned_response)
        
        # Build parsed output for metadata
        parsed_output = {
            'vendorName': {'value': parsed_data.get('vendorName'), 'from': 'LLM'} if parsed_data.get('vendorName') else None,
            'totalAmount': {'value': parsed_data.get('totalAmount'), 'from': 'LLM'} if parsed_data.get('totalAmount') else None,
            'receiptDate': {'value': parsed_data.get('receiptDate'), 'from': 'LLM'} if parsed_data.get('receiptDate') else None,
            'currency': {'value': parsed_data.get('currency'), 'from': 'LLM'} if parsed_data.get('currency') else None,
            'title': {'value': parsed_data.get('title'), 'from': 'LLM (AI)'} if parsed_data.get('title') else None,
            'category': {'value': parsed_data.get('category'), 'from': 'LLM (AI)'} if parsed_data.get('category') else None,
            'description': {'value': parsed_data.get('description'), 'from': 'LLM (AI)'} if parsed_data.get('description') else None,
            'confidence': parsed_data.get('confidence', 0)
        }
        
        # Validate
        validated_data = validate_receipt_data(parsed_data, method='llm')
        
        # Calculate processing time
        processing_time = round(time.time() - start_time, 2)
        
        # Store parsed_output and raw fields in validated_data for metadata
        validated_data['_parsedOutput'] = parsed_output
        validated_data['_usedFields'] = used_fields
        validated_data['_otherFields'] = other_fields
        validated_data['_processingTime'] = processing_time
        
        return validated_data
            
    except json.JSONDecodeError as e:
        print(f"Failed to parse LLM response as JSON: {str(e)}")
        
        # Return default structure with error info
        return {
            'vendorName': None,
            'totalAmount': None,
            'receiptDate': None,
            'currency': None,
            'title': None,
            'category': None,
            'description': None,
            'confidence': 0,
            'additionalInfo': {},
            'parseError': str(e),
            'rawResponse': llm_response[:1000]  # First 1000 chars for debugging
        }

# validate_extracted_data function removed - now using shared data_validator utility

def extract_receipt_id(s3_key: str) -> Optional[str]:
    """Extract receipt ID from S3 key"""
    parts = s3_key.split('/')
    if len(parts) >= 2:
        # Extract from the second-to-last part (receipt ID folder)
        return parts[-2]
    return None