import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Edit, Trash2, Receipt, Calendar, CreditCard, Tag, User, MessageSquare, Clock, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { expenseApi, receiptApi } from '../utils/api';
import { Expense } from '../types';
import { useAsyncOperation } from '../hooks/useAsyncOperation';
import { handleApiError } from '../utils/errorHandler';
import LoadingSpinner from '../components/LoadingSpinner';
import ErrorMessage from '../components/ErrorMessage';
import OCRDataInspector from '../components/OCRDataInspector';

const ExpenseDetail: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [expense, setExpense] = useState<Expense | null>(null);
  // OCR method will come from expense data

  // Fetch expense details
  const [fetchState, fetchActions] = useAsyncOperation({
    onSuccess: (data) => {
      // Processing API response
      if (data?.data?.data) {
        // Expense detail data received
        setExpense(data.data.data);
        // OCR method fetching disabled until receipt API is fixed
      } else if (data?.data) {
        // Fallback in case the structure is different
        // Using fallback data structure
        setExpense(data.data);
        // OCR method fetching disabled until receipt API is fixed
      }
    },
    onError: (error) => {
      handleApiError(error, { context: 'Fetching expense details' });
    },
    showSuccessToast: false
  });

  // OCR method names are now stored as display names in the database

  // OCR method is now included in expense data from the API

  useEffect(() => {
    if (id) {
      fetchActions.execute(() => expenseApi.get(id));
    }
  }, [id]);

  if (fetchState.loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-12 text-center">
            <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Loader2 className="w-8 h-8 text-blue-600 dark:text-blue-400 animate-spin" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">Loading Expense Details</h3>
            <p className="text-gray-600 dark:text-gray-300">Fetching expense information...</p>
          </div>
        </div>
      </div>
    );
  }

  if (fetchState.error || !expense) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto">
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6">
            <ErrorMessage
              title="Failed to load expense"
              message={fetchState.error || 'Expense not found'}
              onRetry={() => fetchActions.execute(() => expenseApi.get(id!))}
              variant="card"
            />
          </div>
        </div>
      </div>
    );
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'submitted':
        return <CheckCircle size={20} className="text-green-500" />;
      case 'processing':
        return <Clock size={20} className="text-blue-500" />;
      default:
        return <Receipt size={20} className="text-gray-400" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'submitted':
        return 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300 border-green-200 dark:border-green-800';
      case 'processing':
        return 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      default:
        return 'bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-300 border-gray-200 dark:border-gray-600';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'submitted':
        return 'Submitted';
      case 'processing':
        return 'Processing';
      default:
        return status;
    }
  };

  const canEdit = false; // No editing after submission in simplified workflow
  const canDelete = false; // No deletion after submission in simplified workflow

  // Helper function to safely format dates
  const formatDate = (dateString: string | undefined, formatString: string) => {
    if (!dateString) return 'No date';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return 'Invalid date';
      return format(date, formatString);
    } catch (error) {
      console.error('Date formatting error:', error);
      return 'Invalid date';
    }
  };

  // Helper function to safely format amounts
  const formatAmount = (amount: number | undefined) => {
    if (typeof amount !== 'number' || isNaN(amount)) return '0.00';
    return amount.toFixed(2);
  };

  // Helper function to safely format category/payment method strings
  const formatString = (str: string | undefined, fallback: string = 'Not specified') => {
    if (!str || typeof str !== 'string') return fallback;
    return str.replace('_', ' ');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header with Back Button */}
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
          <button
            onClick={() => navigate('/expenses')}
            className="flex items-center space-x-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white transition-colors duration-200 mb-4"
          >
            <ArrowLeft size={20} />
            <span>Back to Expenses</span>
          </button>
          
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Expense Details</h1>
              <p className="text-gray-600 dark:text-gray-300">View receipt and expense information</p>
            </div>
            <div className="flex items-center space-x-3">
              {getStatusIcon(expense.status)}
              <span className={`px-3 py-1 rounded-full text-sm font-medium border ${getStatusColor(expense.status)}`}>
                {getStatusText(expense.status)}
              </span>
            </div>
          </div>
        </div>



        {/* Expense Information - Bottom Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Basic Info Card */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <div className="text-center mb-6">
              <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                {expense.title || 'Untitled Expense'}
              </h3>
              <p className="text-4xl font-bold text-blue-600 dark:text-blue-400 mb-2">
                {expense.currency === 'USD' ? '$' : expense.currency === 'EUR' ? '€' : expense.currency === 'NOK' ? 'kr' : (expense.currency || 'USD')}
                {formatAmount(expense.amount)}
              </p>
              <p className="text-gray-600 dark:text-gray-300">
                {expense.merchantName || 'No merchant'} • {formatDate(expense.expenseDate, 'MMM d, yyyy')}
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700">
                <span className="text-gray-600 dark:text-gray-400">Category</span>
                <span className="font-medium text-gray-900 dark:text-white capitalize">
                  {formatString(expense.category, 'No category')}
                </span>
              </div>
              
              <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700">
                <span className="text-gray-600 dark:text-gray-400">Date</span>
                <span className="font-medium text-gray-900 dark:text-white">
                  {formatDate(expense.expenseDate, 'MMM d, yyyy')}
                </span>
              </div>
              
              {expense.paymentMethod && (
                <div className="flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700">
                  <span className="text-gray-600 dark:text-gray-400">Payment Method</span>
                  <span className="font-medium text-gray-900 dark:text-white capitalize">
                    {formatString(expense.paymentMethod, 'No payment method')}
                  </span>
                </div>
              )}
              
              <div className="flex items-center justify-between py-3">
                <span className="text-gray-600 dark:text-gray-400">Created</span>
                <span className="font-medium text-gray-900 dark:text-white">
                  {formatDate(expense.createdAt, 'MMM d, yyyy')}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            {(canEdit || canDelete) && (
              <div className="flex space-x-3 mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                {canEdit && (
                  <button
                    onClick={() => navigate(`/expenses/${id}/edit`)}
                    className="bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white px-4 py-2 rounded-lg font-medium transition-all duration-200 flex items-center space-x-2"
                  >
                    <Edit size={16} />
                    <span>Edit Expense</span>
                  </button>
                )}
                
                {canDelete && (
                  <button className="text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/20 px-4 py-2 rounded-lg transition-all duration-200 flex items-center space-x-2">
                    <Trash2 size={16} />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Additional Details Card */}
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Additional Information</h3>
            
            {expense.merchantName && (
              <div className="mb-4">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">Merchant</p>
                <p className="font-medium text-gray-900 dark:text-white">{expense.merchantName}</p>
              </div>
            )}
            
            {expense.description && (
              <div className="mb-4">
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">Description</p>
                <p className="text-gray-900 dark:text-white bg-gray-50 dark:bg-gray-700 rounded-lg p-3">
                  {expense.description}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* OCR Insights - Full Width Third Container */}
        {expense.ocrMetadata && (
          <OCRDataInspector ocrMetadata={expense.ocrMetadata} />
        )}

      </div>
    </div>
  );
};

export default ExpenseDetail;