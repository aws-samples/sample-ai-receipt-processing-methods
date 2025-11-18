import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Camera, Receipt, User } from 'lucide-react';

const BottomNavigation: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { path: '/', icon: Home, label: 'Home' },
    { path: '/camera', icon: Camera, label: 'Capture' },
    { path: '/expenses', icon: Receipt, label: 'Expenses' },
    { path: '/profile', icon: User, label: 'Profile' },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white shadow-lg border-t border-gray-200 mobile-safe-bottom md:hidden" role="navigation" aria-label="Bottom navigation">
      <div className="container-app">
        <div className="flex justify-around py-2" role="tablist">
          {navItems.map(({ path, icon: Icon, label }) => {
            const isActive = location.pathname === path;
            
            return (
              <button
                key={path}
                onClick={() => navigate(path)}
                className={`flex flex-col items-center py-3 px-2 min-w-0 flex-1 touch-target transition-all duration-200 ${
                  isActive
                    ? 'text-blue-600'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
                role="tab"
                aria-selected={isActive}
                aria-current={isActive ? 'page' : undefined}
                aria-label={`Navigate to ${label} page`}
              >
                <div className={`p-2 rounded-xl transition-all duration-200 ${
                  isActive ? 'bg-blue-100' : 'hover:bg-gray-100'
                }`} aria-hidden="true">
                  <Icon size={20} />
                </div>
                <span className="text-xs font-semibold truncate mt-1">{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};

export default BottomNavigation;