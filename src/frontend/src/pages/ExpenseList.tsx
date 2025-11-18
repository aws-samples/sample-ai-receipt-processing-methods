import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Plus, Search, Filter, Receipt, Clock, CheckCircle, XCircle, Loader2, Camera } from 'lucide-react';
import { format } from 'date-fns';
import { expenseApi } from '../utils/api';
import { Expense } from '../types';
import ErrorMessage from '../components/ErrorMessage';
import LoadingButton from '../components/LoadingButton';
import { useAsyncOperation } from '../hooks/useAsyncOperation';
import { handleApiError } from '../utils/errorHandler';

const ExpenseList: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [showFilters, setShowFilters] = useState(false);
  
  // State for API data
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const pageSize = 20;

  // Async operation hooks
  const [fetchState, fetchActions] = useAsyncOperation({
    onSuccess: (data) => {
      if (data) {
        // Handle the actual API response structure
        const apiResponse = data as any;
        // Processing API response data
        
        setExpenses(apiResponse.data?.expenses || []);
        setTotalCount(apiResponse.data?.count || 0);
        setHasMore(!!apiResponse.data?.nextToken);
        setCurrentPage(1);
        
        // Frontend state updated
      }
    },
    onError: (error) => {
      setExpenses([]);
      handleApiError(error, { context: 'Fetching expenses' });
    },
    showSuccessToast: false,
    showErrorToast: false
  });

  const [loadMoreState, loadMoreActions] = useAsyncOperation({
    onSuccess: (data) => {
      if (data) {
        // Handle the actual API response structure for load more
        const apiResponse = data as any;
        setExpenses(prev => [...prev, ...(apiResponse.data?.expenses || [])]);
        setTotalCount(apiResponse.data?.count || 0);
        setHasMore(!!apiResponse.data?.nextToken);
        setCurrentPage(prev => prev + 1);
      }
    },
    onError: (error) => {
      handleApiError(error, { context: 'Loading more expenses' });
    },
    showSuccessToast: false
  });

  // Fetch expenses from API
  const fetchExpenses = async (page: number = 1) => {
    const params: any = {
      page,
      pageSize,
    };

    // Add filter if not 'all'
    if (selectedFilter !== 'all') {
      params.status = selectedFilter;
    }

    console.log('📋 Fetching expenses with params:', params);
    const response = await expenseApi.list(params);

    if (response.success && response.data) {
      console.log('✅ Expenses loaded successfully');
      // API response received successfully
      return response.data;
    } else {
      console.error('❌ API response failed:', response);
      throw new Error(response.error?.message || 'Failed to fetch expenses');
    }
  };

  const loadMoreExpenses = async () => {
    const params: any = {
      page: currentPage + 1,
      pageSize,
    };

    if (selectedFilter !== 'all') {
      params.status = selectedFilter;
    }

    const response = await expenseApi.list(params);

    if (response.success && response.data) {
      return response.data;
    } else {
      throw new Error(response.error?.message || 'Failed to load more expenses');
    }
  };

  // Load expenses on component mount and when filter changes
  useEffect(() => {
    fetchActions.execute(() => fetchExpenses(1));
  }, [selectedFilter]);

  // Refresh expenses when navigating to this page
  useEffect(() => {
    // Only refresh if we're on the expenses page (not on expense detail pages)
    if (location.pathname === '/expenses') {
      console.log('📍 Navigated to expenses page, refreshing data...');
      fetchActions.execute(() => fetchExpenses(1));
    }
  }, [location.pathname]);

  // Refresh data when coming back from expense creation
  useEffect(() => {
    // Check if we have navigation state indicating a new expense was created
    if (location.state && (location.state as any).refreshExpenses) {
      console.log('🔄 Expense created, refreshing list...');
      fetchActions.execute(() => fetchExpenses(1));
      // Clear the state to prevent repeated refreshes
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  // Refresh data when window regains focus (user comes back to tab)
  useEffect(() => {
    const handleFocus = () => {
      console.log('👁️ Window focused, refreshing expenses...');
      fetchActions.execute(() => fetchExpenses(1));
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, []);

  // Refresh expenses
  const handleRefresh = () => {
    fetchActions.execute(() => fetchExpenses(1));
  };

  // Load more expenses (pagination)
  const handleLoadMore = () => {
    if (hasMore && !loadMoreState.loading) {
      loadMoreActions.execute(loadMoreExpenses);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'submitted':
        return <CheckCircle size={16} className="text-green-500" />;
      case 'processing':
        return <Clock size={16} className="text-blue-500" />;
      default:
        return <Receipt size={16} className="text-gray-400" />;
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

  // Client-side search filtering (API filtering is done server-side by status)
  const filteredExpenses = (expenses || []).filter(expense => {
    if (!searchTerm) return true;
    
    const searchLower = searchTerm.toLowerCase();
    return (
      expense.title.toLowerCase().includes(searchLower) ||
      expense.merchantName?.toLowerCase().includes(searchLower) ||
      expense.description?.toLowerCase().includes(searchLower) ||
      expense.category.toLowerCase().includes(searchLower)
    );
  });

  const filterOptions = [
    { value: 'all', label: 'All Expenses' },
    { value: 'submitted', label: 'Submitted' },
    { value: 'processing', label: 'Processing' },
  ];

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4" role="main">
      {/* Header Card */}
      <div className="max-w-4xl mx-auto">
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">My Expenses</h1>
              <p className="text-gray-600 dark:text-gray-300">Track and manage your business expenses</p>
            </div>
            <button
              onClick={() => navigate('/camera')}
              className="bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white px-6 py-3 rounded-xl font-medium shadow-lg hover:shadow-xl transition-all duration-200 flex items-center space-x-2"
            >
              <Camera size={20} />
              <span>New Expense</span>
            </button>
          </div>
        </div>

        {/* Search and Filter Card */}
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6 mb-6">
          <div className="space-y-4">
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              <input
                type="text"
                placeholder="Search expenses..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-3 bg-gray-50 dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
                aria-label="Search expenses by title, merchant, description, or category"
              />
            </div>
            
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className="flex items-center space-x-2 px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-all duration-200"
                  aria-expanded={showFilters}
                  aria-controls="filter-panel"
                  aria-label="Toggle expense filters"
                >
                  <Filter size={16} aria-hidden="true" />
                  <span className="text-sm font-medium">Filter</span>
                </button>
                
                <LoadingButton
                  onClick={handleRefresh}
                  loading={fetchState.loading}
                  loadingText="Refreshing..."
                  variant="ghost"
                  size="sm"
                  className="px-4 py-2 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-all duration-200"
                  title="Refresh expenses"
                >
                  Refresh
                </LoadingButton>
              </div>
            </div>
            
            {showFilters && (
              <div id="filter-panel" className="bg-gray-50 dark:bg-gray-700 rounded-xl p-4 border border-gray-200 dark:border-gray-600" role="region" aria-labelledby="filter-heading">
                <h3 id="filter-heading" className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Filter by status</h3>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="filter-heading">
                  {filterOptions.map(option => (
                    <button
                      key={option.value}
                      onClick={() => setSelectedFilter(option.value)}
                      className={`p-3 text-sm rounded-lg border transition-all duration-200 ${
                        selectedFilter === option.value
                          ? 'bg-blue-100 dark:bg-blue-900 border-blue-300 dark:border-blue-600 text-blue-700 dark:text-blue-300 shadow-sm'
                          : 'bg-white dark:bg-gray-600 border-gray-200 dark:border-gray-500 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-500 hover:border-gray-300 dark:hover:border-gray-400'
                      }`}
                      role="radio"
                      aria-checked={selectedFilter === option.value}
                      aria-label={`Filter by ${option.label}`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Error State */}
        {fetchState.error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-2xl p-6 mb-6">
            <ErrorMessage
              title="Failed to load expenses"
              message={fetchState.error}
              onRetry={fetchActions.retry}
              onDismiss={fetchActions.clearError}
              variant="card"
              className="animate-slide-down"
            />
          </div>
        )}

        {/* Loading State */}
        {fetchState.loading && expenses.length === 0 && (
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-12 text-center">
            <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
              <Loader2 className="w-8 h-8 text-blue-600 dark:text-blue-400 animate-spin" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">Loading Your Expenses</h3>
            <p className="text-gray-600 dark:text-gray-300">Fetching your latest expense data...</p>
          </div>
        )}

        {/* Expense List */}
        {!fetchState.loading || expenses.length > 0 ? (
          <section aria-labelledby="expenses-heading">
            <h2 id="expenses-heading" className="sr-only">
              {filteredExpenses.length > 0 
                ? `${filteredExpenses.length} expenses found`
                : 'No expenses found'
              }
            </h2>
            
            {filteredExpenses.length === 0 && !fetchState.loading ? (
              <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-12 text-center">
                <div className="w-16 h-16 bg-gray-100 dark:bg-gray-700 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Receipt size={32} className="text-gray-400 dark:text-gray-500" />
                </div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">No expenses found</h3>
                <p className="text-gray-600 dark:text-gray-300 mb-6">
                  {searchTerm 
                    ? 'Try adjusting your search criteria.'
                    : selectedFilter !== 'all'
                    ? `No expenses found with status "${getStatusText(selectedFilter)}".`
                    : 'Start by creating your first expense or capturing a receipt.'
                  }
                </p>
                <button
                  onClick={() => navigate('/expenses/new')}
                  className="bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white px-6 py-3 rounded-xl font-medium shadow-lg hover:shadow-xl transition-all duration-200"
                >
                  Create Expense
                </button>
              </div>
            ) : (
              <div className="space-y-4" role="list" aria-label="Expense list">
                {filteredExpenses.map(expense => (
                  <article
                    key={expense.expenseId}
                    onClick={() => navigate(`/expenses/${expense.expenseId}`)}
                    className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-6 hover:shadow-xl hover:scale-[1.02] transition-all duration-200 cursor-pointer group"
                    role="listitem"
                    aria-labelledby={`expense-${expense.expenseId}-title`}
                    aria-describedby={`expense-${expense.expenseId}-details`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-3 mb-3">
                          <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/50 rounded-full flex items-center justify-center group-hover:bg-blue-200 dark:group-hover:bg-blue-800/70 transition-colors duration-200">
                            {expense.receiptId ? (
                              <Receipt size={20} className="text-blue-600 dark:text-blue-400" aria-label="Has receipt" />
                            ) : (
                              <span className="text-blue-600 dark:text-blue-400 font-semibold text-sm">
                                {expense.currency}
                              </span>
                            )}
                          </div>
                          <div>
                            <h3 id={`expense-${expense.expenseId}-title`} className="text-lg font-semibold text-gray-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors duration-200">
                              {expense.title}
                            </h3>
                            <p className="text-sm text-gray-500 dark:text-gray-400">
                              {expense.merchantName || 'No merchant'} • {format(new Date(expense.expenseDate), 'MMM d, yyyy')}
                            </p>
                          </div>
                        </div>
                        
                        <div className="flex items-center space-x-3">
                          <div className="flex items-center space-x-2">
                            <span aria-hidden="true">{getStatusIcon(expense.status)}</span>
                            <span className="text-sm font-medium text-gray-600 dark:text-gray-300">
                              {getStatusText(expense.status)}
                            </span>
                          </div>
                          <div className="w-1 h-1 bg-gray-300 dark:bg-gray-600 rounded-full"></div>
                          <span className="text-sm text-gray-500 dark:text-gray-400 capitalize">
                            {expense.category.replace('_', ' ')}
                          </span>
                        </div>
                      </div>
                      
                      <div className="text-right ml-4">
                        <p className="text-2xl font-bold text-gray-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors duration-200" aria-label={`Amount: ${expense.currency === 'USD' ? 'dollars' : expense.currency} ${expense.amount.toFixed(2)}`}>
                          {expense.currency === 'USD' ? '$' : expense.currency === 'EUR' ? '€' : expense.currency === 'NOK' ? 'kr' : expense.currency}
                          {expense.amount.toFixed(2)}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
            
            {/* Load More Button */}
            {hasMore && (
              <div className="text-center pt-6">
                <LoadingButton
                  onClick={handleLoadMore}
                  loading={loadMoreState.loading}
                  loadingText="Loading more..."
                  variant="secondary"
                  className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm border border-gray-200 dark:border-gray-600 hover:bg-white dark:hover:bg-gray-700 hover:shadow-lg px-8 py-3 rounded-xl font-medium transition-all duration-200 text-gray-900 dark:text-white"
                  aria-describedby="load-more-description"
                >
                  Load More
                </LoadingButton>
                <p id="load-more-description" className="sr-only">
                  Load more expenses from the server
                </p>
                
                {loadMoreState.error && (
                  <div className="mt-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 max-w-md mx-auto">
                    <ErrorMessage
                      title="Failed to load more expenses"
                      message={loadMoreState.error}
                      onRetry={loadMoreActions.retry}
                      onDismiss={loadMoreActions.clearError}
                      variant="inline"
                    />
                  </div>
                )}
              </div>
            )}
            
            {/* Results Summary */}
            {filteredExpenses.length > 0 && (
              <div className="text-center pt-6">
                <div className="bg-white/60 dark:bg-gray-800/60 backdrop-blur-sm rounded-xl px-4 py-2 inline-block border border-white/20 dark:border-gray-700/20" role="status" aria-live="polite">
                  <span className="text-sm text-gray-600 dark:text-gray-300 font-medium">
                    Showing {filteredExpenses.length} of {totalCount} expenses
                    {searchTerm && ` matching "${searchTerm}"`}
                  </span>
                </div>
              </div>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
};

export default ExpenseList;