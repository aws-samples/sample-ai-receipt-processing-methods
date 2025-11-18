import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { User, Mail, Phone, Shield, LogOut, Edit, Loader2 } from 'lucide-react';
import LoadingSpinner from '../components/LoadingSpinner';
import LoadingButton from '../components/LoadingButton';
import ErrorMessage from '../components/ErrorMessage';
import { useAsyncOperation } from '../hooks/useAsyncOperation';
import { handleApiError } from '../utils/errorHandler';
import { showSuccess, showError } from '../utils/notifications';
import toast from 'react-hot-toast';
import api from '../utils/api';

interface UserProfile {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'employee' | 'admin';
  organizationId: string;
  managerId?: string;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
}





const Profile: React.FC = () => {
  const { user, signOut } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);


  
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    role: '',
  });

  // Async operation hooks
  const [loadProfileState, loadProfileActions] = useAsyncOperation({
    onSuccess: (data) => {
      if (data) {
        const profile = data.user || data;
        setUserProfile(profile as UserProfile);
        setFormData({
          firstName: profile.firstName || '',
          lastName: profile.lastName || '',
          email: profile.email || '',
          phone: '',
          role: profile.role || '',
        });
      }
    },
    onError: (error) => {
      handleApiError(error, { context: 'Loading profile' });
    },
    showSuccessToast: false,
    showErrorToast: false
  });

  const [updateProfileState, updateProfileActions] = useAsyncOperation({
    onSuccess: (data) => {
      if (data?.user) {
        setUserProfile(data.user);
      }
      showSuccess('Profile updated successfully!');
      setIsEditing(false);
    },
    onError: (error) => {
      handleApiError(error, { context: 'Updating profile' });
    },
    showSuccessToast: false
  });





  // Load user profile and statistics on component mount
  useEffect(() => {
    loadUserDataWithStats();
  }, []);

  const loadUserData = async () => {
    // Load user profile
    const profileResponse = await api.user.getProfile();
    if (profileResponse.success && profileResponse.data) {
      return profileResponse.data;
    } else {
      throw new Error(profileResponse.error?.message || 'Failed to load profile');
    }
  };

  const loadUserDataWithStats = async () => {
    await loadProfileActions.execute(loadUserData);
  };





  const handleSave = async () => {
    // Prepare update data (only include fields that can be updated)
    const updateData: any = {};
    
    if (formData.firstName !== userProfile?.firstName) {
      updateData.firstName = formData.firstName;
    }
    if (formData.lastName !== userProfile?.lastName) {
      updateData.lastName = formData.lastName;
    }
    
    // Only proceed if there are changes
    if (Object.keys(updateData).length === 0) {
      toast('No changes to save', { icon: 'ℹ️' });
      setIsEditing(false);
      return;
    }
    
    updateProfileActions.execute(async () => {
      const response = await api.user.updateProfile(updateData);
      
      if (response.success) {
        return response.data;
      } else {
        throw new Error(response.error?.message || 'Failed to update profile');
      }
    });
  };



  const handleSignOut = () => {
    if (confirm('Are you sure you want to sign out?')) {
      signOut();
    }
  };

  // Show loading state
  if (loadProfileState.loading && !userProfile) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8">
            <div className="flex items-center justify-center py-12">
              <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
              <span className="ml-3 text-gray-600 dark:text-gray-300 font-medium">Loading your profile...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Show error state
  if (loadProfileState.error && !userProfile) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
        <div className="max-w-4xl mx-auto">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8">
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-red-100 dark:bg-red-900/50 rounded-full flex items-center justify-center mx-auto mb-4">
                <User size={32} className="text-red-600 dark:text-red-400" />
              </div>
              <h3 className="text-lg font-semibold text-red-800 dark:text-red-300 mb-2">Failed to Load Profile</h3>
              <p className="text-red-600 dark:text-red-400 mb-6">{loadProfileState.error}</p>
              <button
                onClick={loadProfileActions.retry}
                className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white px-6 py-3 rounded-xl font-semibold shadow-lg hover:shadow-xl transition-all duration-300"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 dark:from-gray-900 dark:via-gray-800 dark:to-blue-900 p-4 pb-20 md:pb-4">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Profile Header */}
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8">
          <div className="flex items-center space-x-6">
            <div className="w-20 h-20 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-lg">
              <span className="text-white text-2xl font-bold">
                {(formData.firstName[0] || '').toUpperCase()}{(formData.lastName[0] || '').toUpperCase()}
              </span>
            </div>
            <div className="flex-1">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-1">
                {formData.firstName} {formData.lastName}
              </h2>
              <p className="text-gray-600 dark:text-gray-300 mb-2">{formData.email}</p>
              <div className="flex items-center space-x-2">
                <span className="bg-blue-100 dark:bg-blue-900/50 text-blue-800 dark:text-blue-300 px-3 py-1 rounded-full text-sm font-medium capitalize">
                  {formData.role}
                </span>
              </div>
            </div>
            <button
              onClick={() => setIsEditing(!isEditing)}
              disabled={updateProfileState.loading}
              className="bg-gradient-to-r from-gray-600 to-gray-700 hover:from-gray-700 hover:to-gray-800 disabled:from-gray-400 disabled:to-gray-500 text-white p-3 rounded-xl shadow-lg hover:shadow-xl transition-all duration-300"
              title="Edit profile"
            >
              {updateProfileState.loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <Edit size={20} />
              )}
            </button>
          </div>
        </div>

        {/* Profile Form */}
        <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-sm rounded-2xl shadow-lg border border-white/20 dark:border-gray-700/20 p-8">
          <div className="flex items-center space-x-3 mb-6">
            <div className="w-10 h-10 bg-gradient-to-br from-green-500 to-teal-600 rounded-xl flex items-center justify-center">
              <User size={20} className="text-white" />
            </div>
            <h3 className="text-xl font-bold text-gray-900 dark:text-white">Personal Information</h3>
          </div>
        
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-label mb-1">
                First Name
              </label>
              <input
                type="text"
                value={formData.firstName}
                onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
                disabled={!isEditing}
                className="input-field text-gray-900 dark:text-white disabled:bg-gray-50 dark:disabled:bg-gray-700 disabled:text-gray-500 dark:disabled:text-gray-400"
              />
            </div>
            <div>
              <label className="block text-label mb-1">
                Last Name
              </label>
              <input
                type="text"
                value={formData.lastName}
                onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
                disabled={!isEditing}
                className="input-field text-gray-900 dark:text-white disabled:bg-gray-50 dark:disabled:bg-gray-700 disabled:text-gray-500 dark:disabled:text-gray-400"
              />
            </div>
          </div>
          
          <div>
            <label className="block text-label mb-1">
              Email Address
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                type="email"
                value={formData.email}
                disabled
                className="input-field pl-10 disabled:bg-gray-50 dark:disabled:bg-gray-700"
              />
            </div>
            <p className="text-caption mt-1">
              Email cannot be changed. Contact administrator if needed.
            </p>
          </div>
          
          <div>
            <label className="block text-label mb-1">
              Phone Number
            </label>
            <div className="relative">
              <Phone size={16} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                disabled={!isEditing}
                className="input-field pl-10 disabled:bg-gray-50 dark:disabled:bg-gray-700"
                placeholder="+1 (555) 123-4567"
              />
            </div>
          </div>
          

          
          <div>
            <label className="block text-label mb-1">
              Role
            </label>
            <div className="relative">
              <Shield size={16} className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                type="text"
                value={formData.role}
                disabled
                className="input-field pl-10 disabled:bg-gray-50 dark:disabled:bg-gray-700 capitalize"
              />
            </div>
          </div>
        </div>
        
        {/* Update Profile Error */}
        {updateProfileState.error && (
          <ErrorMessage
            title="Failed to update profile"
            message={updateProfileState.error}
            onRetry={updateProfileActions.retry}
            onDismiss={updateProfileActions.clearError}
            variant="inline"
            className="mt-4"
          />
        )}
        
        {isEditing && (
          <div className="flex space-x-2 mt-4">
            <LoadingButton
              onClick={handleSave}
              loading={updateProfileState.loading}
              loadingText="Saving..."
              variant="primary"
            >
              Save Changes
            </LoadingButton>
            <button
              onClick={() => {
                setIsEditing(false);
                updateProfileActions.clearError();
                // Reset form data to original values
                if (userProfile) {
                  setFormData({
                    firstName: userProfile.firstName || '',
                    lastName: userProfile.lastName || '',
                    email: userProfile.email || '',
                    phone: '',
                    role: userProfile.role || '',
                  });
                }
              }}
              disabled={updateProfileState.loading}
              className="btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
          </div>
        )}

        {/* Sign Out */}
        <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={handleSignOut}
            className="w-full flex items-center justify-center space-x-3 py-4 px-6 bg-gradient-to-r from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transition-all duration-300 transform hover:scale-[1.02]"
          >
            <LogOut size={20} />
            <span>Sign Out</span>
          </button>
        </div>
        </div>
        </div>
    </div>
  );
};

export default Profile;