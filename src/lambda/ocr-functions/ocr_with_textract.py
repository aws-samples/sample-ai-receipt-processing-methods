"""
Receipt OCR Processing Lambda - Python
Handles Textract OCR extraction with enhanced data processing
"""
import json
import boto3
import re
import time
from typing import Dict, Any, Optional

# Import shared utilities
from date_parser import parse_receipt_date
from amount_parser import parse_receipt_amount
from data_validator import validate_receipt_data, calculate_confidence_from_scores

# Initialize AWS clients
textract = boto3.client('textract')

def ocr_with_textract(event, context):
    """Main Lambda handler for OCR processing - Step Functions integration"""
    try:
        # Step Functions format
        s3_bucket = event['bucket']
        s3_key = event['key']
        receipt_id = event.get('receiptId') or extract_receipt_id(s3_key)
        
        print("=" * 80)
        print("🚀 STARTING OCR PROCESSING - TEXTRACT EXPENSE")
        print(f"Receipt ID: {receipt_id}")
        print(f"S3 Location: s3://{s3_bucket}/{s3_key}")
        print("=" * 80)
        
        if not receipt_id:
            raise ValueError("Could not extract receipt ID from S3 key")
        
        # Process with Textract and return extracted data
        extracted_data = process_with_textract(s3_bucket, s3_key)
        
        print("=" * 80)
        print("✅ OCR PROCESSING COMPLETED SUCCESSFULLY - TEXTRACT EXPENSE")
        print("=" * 80)
        
        return {
            'extractedData': extracted_data
        }
        
    except Exception as e:
        print("=" * 80)
        print("❌ ERROR IN OCR PROCESSING - TEXTRACT EXPENSE")
        print(f"Error: {str(e)}")
        print("=" * 80)
        
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }

def process_with_textract(bucket: str, key: str) -> Dict[str, Any]:
    """Process document with Textract and extract key data"""
    
    start_time = time.time()
    
    # Call Textract
    response = textract.analyze_expense(
        Document={'S3Object': {'Bucket': bucket, 'Name': key}}
    )
    
    # Extract structured data
    extracted_data = {
        'vendorName': None,
        'totalAmount': None,
        'receiptDate': None,
        'currency': None,
        'confidence': 0
    }
    
    # Track which raw fields were used for mapping
    field_mapping = {}
    
    if not response.get('ExpenseDocuments'):
        print("No ExpenseDocuments found in Textract response")
        return extracted_data
    
    document = response['ExpenseDocuments'][0]
    confidences = []
    
    # Log complete raw Textract response (before any parsing)
    print("=" * 80)
    print("📦 RAW TEXTRACT RESPONSE (Complete):")
    print(json.dumps(response, default=str))
    print("=" * 80)
    
    # Build "Fields We Use" - standardized schema (will be populated)
    used_fields = {
        'vendorName': None,
        'totalAmount': None,
        'receiptDate': None,
        'currency': None,
        'title': None,
        'category': None,
        'description': None
    }
    
    # Build "Other Detected Fields" - raw Textract SummaryFields as flat dictionary
    other_fields = {}
    
    # Extract summary fields
    for field in document.get('SummaryFields', []):
        field_type = field.get('Type', {}).get('Text', '')
        field_value = field.get('ValueDetection', {}).get('Text', '')
        confidence = field.get('ValueDetection', {}).get('Confidence', 0)
        
        # Extract Currency information that Textract provides
        currency_info = field.get('Currency', {})
        currency_code = currency_info.get('Code', '')
        currency_confidence = currency_info.get('Confidence', 0)
        
        # Store ALL Textract fields in "Other Detected Fields"
        if field_value and confidence > 50:
            other_fields[field_type] = f"{field_value} ({confidence:.1f}%)"
        
        # Use different confidence thresholds for different field types
        min_confidence = 50 if field_type == 'VENDOR_NAME' else 70
        
        if confidence > min_confidence:
            confidences.append(confidence)
            
            if field_type == 'VENDOR_NAME':
                extracted_data['vendorName'] = clean_text(field_value)
                field_mapping['vendorName'] = 'VENDOR_NAME'
                used_fields['vendorName'] = field_value

            elif field_type == 'TOTAL':
                # First try to use Textract's value directly, then fallback to parsing
                try:
                    # Test if Textract already gives us a proper decimal number
                    direct_value = float(field_value)
                    extracted_data['totalAmount'] = direct_value
                except ValueError:
                    # Fallback to our parsing logic
                    extracted_data['totalAmount'] = parse_receipt_amount(field_value)
                
                field_mapping['totalAmount'] = 'TOTAL'
                used_fields['totalAmount'] = field_value
                
                # Store currency info if available
                if currency_code:
                    extracted_data['currency'] = currency_code
                    field_mapping['currency'] = 'TOTAL.currency'
                    used_fields['currency'] = currency_code
                    
            elif field_type == 'INVOICE_RECEIPT_DATE':
                extracted_data['receiptDate'] = parse_receipt_date(field_value)
                field_mapping['receiptDate'] = 'INVOICE_RECEIPT_DATE'
                used_fields['receiptDate'] = field_value
            elif field_type == 'OTHER':
                # Check if OTHER field contains a date (common for non-English receipts)
                if not extracted_data['receiptDate']:  # Only if we haven't found a date yet
                    potential_date = parse_receipt_date(field_value)
                    if potential_date:
                        extracted_data['receiptDate'] = potential_date
                        field_mapping['receiptDate'] = 'OTHER (date detected)'
                        used_fields['receiptDate'] = field_value
    
    # Log raw detected fields
    print("=" * 80)
    print("📋 RAW DETECTED FIELDS (from Textract Expense):")
    print("🎯 Fields We Use:", json.dumps(used_fields, default=str))
    print("📦 Other Detected Fields (Textract SummaryFields):")
    for field_name, field_value in other_fields.items():
        print(f"  {field_name}: {field_value}")
    print("=" * 80)
    
    # Calculate overall confidence using shared utility
    extracted_data['confidence'] = calculate_confidence_from_scores(confidences)
    
    # Log parsed output with parsing methods and field mapping
    print("=" * 80)
    parsed_output = {
        'vendorName': {
            'value': extracted_data['vendorName'],
            'from': field_mapping.get('vendorName', 'not detected')
        } if extracted_data['vendorName'] else None,
        'totalAmount': {
            'value': extracted_data['totalAmount'],
            'from': field_mapping.get('totalAmount', 'not detected'),
            'parser': 'amount_parser'
        } if extracted_data['totalAmount'] else None,
        'receiptDate': {
            'value': extracted_data['receiptDate'],
            'from': field_mapping.get('receiptDate', 'not detected'),
            'parser': 'date_parser'
        } if extracted_data['receiptDate'] else None,
        'currency': {
            'value': extracted_data['currency'],
            'from': field_mapping.get('currency', 'not detected')
        } if extracted_data['currency'] else None,
        'title': 'None (no parsing applied)',
        'category': 'None (no parsing applied)',
        'description': 'None (no parsing applied)',
        'confidence': extracted_data['confidence']
    }
    print("📊 PARSED DATA:", json.dumps(parsed_output, default=str))
    print("=" * 80)
    
    # Validate and clean all extracted data using shared validator
    validated_data = validate_receipt_data(extracted_data, method='textract')
    
    # Log final validated output
    print("=" * 80)
    print("✅ FINAL VALIDATED OUTPUT:", json.dumps(validated_data, default=str))
    print("=" * 80)
    
    # Calculate processing time
    processing_time = time.time() - start_time
    
    # Build OCR metadata using shared utility
    from ocr_metadata_builder import build_ocr_metadata
    ocr_metadata = build_ocr_metadata(
        method='textract-expense',
        processing_time=processing_time,
        confidence=validated_data.get('confidence', 0),
        raw_fields_used=used_fields,
        raw_fields_other=other_fields,
        parsed_data=parsed_output
    )
    
    # Add metadata to validated data
    validated_data['_ocrMetadata'] = ocr_metadata
    
    return validated_data

def clean_text(text: str) -> str:
    """Clean and normalize text"""
    if not text:
        return ""
    return re.sub(r'\s+', ' ', text.strip())

def extract_receipt_id(s3_key: str) -> Optional[str]:
    """Extract receipt ID from S3 key"""
    # Assuming format: receipts/{userId}/{receiptId}.jpg
    parts = s3_key.split('/')
    if len(parts) >= 3:
        filename = parts[-1]
        return filename.split('.')[0]  # Remove extension
    return None