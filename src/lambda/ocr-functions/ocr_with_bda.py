"""
Receipt OCR Processing Lambda - Bedrock Data Automation
Handles document processing using Amazon Bedrock Data Automation with custom blueprint
"""
import json
import boto3
import time
import re
from typing import Dict, Any, Optional
import os

# Import shared utilities
from data_validator import validate_receipt_data

# Initialize AWS clients
bedrock_client = boto3.client('bedrock-data-automation-runtime')
s3_client = boto3.client('s3')
sts_client = boto3.client('sts')

def ocr_with_bda(event, context):
    """Main Lambda handler for OCR processing using Bedrock Data Automation"""
    try:
        s3_bucket = event['bucket']
        s3_key = event['key']
        receipt_id = event.get('receiptId') or extract_receipt_id(s3_key)
        
        print(f"BDA OCR: {receipt_id} | s3://{s3_bucket}/{s3_key}")
        
        if not receipt_id:
            raise ValueError("Could not extract receipt ID from S3 key")
        
        extracted_data = process_with_bda(s3_bucket, s3_key, receipt_id)
        
        print(f"✅ BDA Complete: {receipt_id}")
        
        return {
            'method': 'bedrock-data-automation',
            'extractedData': extracted_data,
            'success': True
        }
        
    except Exception as e:
        print(f"❌ BDA Error: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

def process_with_bda(bucket: str, key: str, receipt_id: str) -> Dict[str, Any]:
    """Process document with Bedrock Data Automation"""
    start_time = time.time()
    
    try:
        # Get configuration
        project_arn = os.environ.get('BDA_PROJECT_ARN')
        if not project_arn:
            raise ValueError("BDA_PROJECT_ARN not set")
        
        account_id = sts_client.get_caller_identity()['Account']
        region = os.environ.get('AWS_REGION')
        if not region:
            raise ValueError('AWS_REGION environment variable is not set')
        profile_arn = f'arn:aws:bedrock:{region}:{account_id}:data-automation-profile/us.data-automation-v1'
        output_bucket = os.environ.get("BDA_OUTPUT_BUCKET_NAME")
        
        # Invoke BDA
        invoke_response = bedrock_client.invoke_data_automation_async(
            inputConfiguration={'s3Uri': f's3://{bucket}/{key}'},
            outputConfiguration={'s3Uri': f's3://{output_bucket}/output/{receipt_id}/'},
            dataAutomationProfileArn=profile_arn,
            dataAutomationConfiguration={'dataAutomationProjectArn': project_arn}
        )
        
        invocation_arn = invoke_response['invocationArn']
        
        # Poll for completion with exponential backoff
        max_wait_time = 300  # Maximum wait time in seconds
        poll_start_time = time.time()
        attempt = 0
        max_attempts = 30
        
        while attempt < max_attempts and (time.time() - poll_start_time) < max_wait_time:
            status_response = bedrock_client.get_data_automation_status(invocationArn=invocation_arn)
            status = status_response['status']
            
            if status == 'Success':
                break
            elif status in ['ServiceError', 'ClientError']:
                raise Exception(f"BDA failed: {status_response.get('errorMessage', 'Unknown error')}")
            
            # Exponential backoff: 2^attempt seconds, capped at 30s
            wait_time = min(2 ** attempt, 30)
            time.sleep(wait_time)
            attempt += 1
        else:
            raise Exception(f"BDA timeout after {max_wait_time}s")
        
        # Parse BDA results from S3
        job_metadata_s3_uri = status_response['outputConfiguration']['s3Uri']
        s3_match = re.match(r's3://([^/]+)/(.+)', job_metadata_s3_uri)
        if not s3_match:
            raise ValueError(f"Invalid S3 URI: {job_metadata_s3_uri}")
        
        metadata_bucket, metadata_key = s3_match.groups()
        
        try:
            # Read job metadata
            metadata_response = s3_client.get_object(Bucket=metadata_bucket, Key=metadata_key)
            job_metadata = json.loads(metadata_response['Body'].read().decode('utf-8'))
            
            # Extract custom output path
            segment_metadata = job_metadata.get('output_metadata', [{}])[0].get('segment_metadata', [{}])[0]
            custom_output_path = segment_metadata.get('custom_output_path')
            
            if custom_output_path and segment_metadata.get('custom_output_status') == 'MATCH':
                # Parse custom output S3 URI
                custom_s3_match = re.match(r's3://([^/]+)/(.+)', custom_output_path)
                if not custom_s3_match:
                    raise ValueError(f"Invalid custom output URI: {custom_output_path}")
                
                custom_bucket, custom_key = custom_s3_match.groups()
                
                # Read custom output
                custom_response = s3_client.get_object(Bucket=custom_bucket, Key=custom_key)
                custom_output = json.loads(custom_response['Body'].read().decode('utf-8'))
                
                # Log compact output (single line)
                print(f"🔍 BDA Output: {json.dumps(custom_output, default=str)[:300]}...")
                
                # Extract inference result
                inference_result = custom_output.get('inference_result', {})
                
                # Extract and log fields
                def get_display_value(field_obj):
                    if field_obj is None:
                        return "Not Detected"
                    if isinstance(field_obj, dict):
                        value = field_obj.get('value')
                        return value if value else "Not Detected"
                    return str(field_obj)
                
                used_fields = {
                    'vendorName': get_display_value(inference_result.get('vendorName')),
                    'totalAmount': get_display_value(inference_result.get('totalAmount')),
                    'receiptDate': get_display_value(inference_result.get('receiptDate')),
                    'currency': get_display_value(inference_result.get('currency')),
                    'category': get_display_value(inference_result.get('category')),
                    'title': get_display_value(inference_result.get('title')),
                    'description': get_display_value(inference_result.get('description'))
                }
                
                print(f"🎯 Fields: {json.dumps(used_fields, default=str)}")
                
                # Other fields (empty for custom blueprint)
                other_fields = {}
                
                # Parse and validate
                extracted_data = parse_bda_receipt_data(inference_result)
                extracted_data.update({
                    'method': 'bedrock-data-automation',
                    'invocationArn': invocation_arn,
                    'confidence': 90
                })
            else:
                raise Exception("No custom output or blueprint didn't match")
                
        except Exception as s3_error:
            print(f"❌ S3 Error: {str(s3_error)}")
            raise
        
        # Build parsed output for metadata
        parsed_output = {
            'vendorName': {'value': extracted_data.get('vendorName'), 'from': 'custom_blueprint.vendorName'} if extracted_data.get('vendorName') else None,
            'totalAmount': {'value': extracted_data.get('totalAmount'), 'from': 'custom_blueprint.totalAmount', 'parser': 'none'} if extracted_data.get('totalAmount') else None,
            'receiptDate': {'value': extracted_data.get('receiptDate'), 'from': 'custom_blueprint.receiptDate', 'parser': 'none'} if extracted_data.get('receiptDate') else None,
            'currency': {'value': extracted_data.get('currency'), 'from': 'custom_blueprint.currency'} if extracted_data.get('currency') else None,
            'category': {'value': extracted_data.get('category'), 'from': 'custom_blueprint.category (AI)'} if extracted_data.get('category') else None,
            'title': {'value': extracted_data.get('title'), 'from': 'custom_blueprint.title (AI)'} if extracted_data.get('title') else None,
            'description': {'value': extracted_data.get('description'), 'from': 'custom_blueprint.description (AI)'} if extracted_data.get('description') else None,
            'confidence': extracted_data.get('confidence', 0)
        }
        
        # Calculate processing time
        processing_time = time.time() - start_time
        
        # Build OCR metadata using shared utility
        from ocr_metadata_builder import build_ocr_metadata
        ocr_metadata = build_ocr_metadata(
            method='bedrock-data-automation',
            processing_time=processing_time,
            confidence=extracted_data.get('confidence', 0),
            raw_fields_used=used_fields,
            raw_fields_other=other_fields,
            parsed_data=parsed_output
        )
        
        # Add metadata to extracted data
        extracted_data['_ocrMetadata'] = ocr_metadata
        
        return extracted_data
        
    except Exception as e:
        print(f"BDA processing failed: {str(e)}")
        raise e

def parse_bda_receipt_data(inference_result: Dict[str, Any]) -> Dict[str, Any]:
    """Parse BDA custom blueprint inference result"""
    try:
        # Extract value from BDA field object
        def get_value(field_obj):
            if field_obj is None:
                return None
            if isinstance(field_obj, dict):
                return field_obj.get('value')
            return field_obj
        
        # Extract fields
        extracted_data = {
            'vendorName': get_value(inference_result.get('vendorName')),
            'totalAmount': get_value(inference_result.get('totalAmount')),
            'receiptDate': get_value(inference_result.get('receiptDate')),
            'currency': get_value(inference_result.get('currency')),
            'category': get_value(inference_result.get('category')) or 'other',
            'title': get_value(inference_result.get('title')),
            'description': get_value(inference_result.get('description')),
            '_totalAmountSource': 'custom_blueprint.totalAmount'
        }
        
        # Validate
        return validate_receipt_data(extracted_data, method='bda')
        
    except Exception as e:
        print(f"❌ Parse error: {str(e)}")
        raise

def extract_receipt_id(s3_key: str) -> Optional[str]:
    """Extract receipt ID from S3 key"""
    parts = s3_key.split('/')
    if len(parts) >= 3:
        filename = parts[-1]
        return filename.split('.')[0]
    return None