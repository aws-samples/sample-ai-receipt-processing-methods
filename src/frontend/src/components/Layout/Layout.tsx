import React, { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Camera } from 'lucide-react';
import Header from './Header';
import BottomNavigation from './BottomNavigation';
import { useAuth } from '../../contexts/AuthContext';
import { FAB } from '../ui/fab';

interface LayoutProps {
  children: ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  
  // Hide bottom navigation on camera page for full-screen experience
  const hideBottomNav = location.pathname === '/camera';
  
  // Show FAB on mobile for quick camera access (except on camera page itself)
  const showFAB = !hideBottomNav && (location.pathname === '/' || location.pathname === '/expenses');

  return (
    <div className="min-h-screen bg-background transition-colors duration-200">
      <Header user={user} signOut={signOut} queuedCount={0} />
      
      {/* Main content area - pages will provide their own main element if needed */}
      <div className={`${hideBottomNav ? 'pb-4' : 'pb-20 md:pb-4'} pt-16`} role="main">
        <div className="animate-fade-in">
          {children}
        </div>
      </div>
      
      {!hideBottomNav && <BottomNavigation />}
      
      {/* Mobile FAB for quick camera access */}
      {showFAB && (
        <div className="md:hidden">
          <FAB
            icon={<Camera size={24} />}
            ariaLabel="Quick capture expense with camera"
            onClick={() => navigate('/camera')}
            position="bottom-right"
            size="lg"
            variant="primary"
          />
        </div>
      )}
    </div>
  );
};

export default Layout;