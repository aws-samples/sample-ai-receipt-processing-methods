import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Receipt } from 'lucide-react';
import WelcomeBanner from '../components/WelcomeBanner';
import { ActionCard } from '../components/ui/action-card';
import { ResponsiveContainer, ResponsiveGrid } from '../components/ui';
import { useMobileViewport, useHapticFeedback } from '../hooks/useMobileInteractions';

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { isMobile } = useMobileViewport();
  const { lightTap } = useHapticFeedback();

  const quickActions = [
    {
      title: 'Capture Expense',
      description: 'Take a photo of your receipt',
      icon: <Camera size={24} />,
      action: () => {
        if (isMobile) lightTap();
        navigate('/camera');
      },
      variant: 'solid' as const,
    },
    {
      title: 'My Expenses',
      description: 'View all expenses',
      icon: <Receipt size={24} />,
      action: () => {
        if (isMobile) lightTap();
        navigate('/expenses');
      },
      variant: 'outlined' as const,
    },
  ];

  return (
    <ResponsiveContainer className="py-4 sm:py-6 lg:py-8 pb-20 md:pb-6 lg:pb-8 animate-fade-in" spacing="lg" role="main" id="main-content">
      {/* Dashboard Header */}
      <header className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3">
          <h1 className="text-page-title">Dashboard</h1>
        </div>
      </header>

      {/* Welcome Banner */}
      <WelcomeBanner className="animate-slide-up" />

      {/* Quick Actions */}
      <section className="animate-slide-up" style={{ animationDelay: '0.1s' }} aria-labelledby="quick-actions-heading">
        <h2 id="quick-actions-heading" className="text-section-title mb-4">Quick Actions</h2>
        <ResponsiveGrid columns="actions" role="group" aria-label="Quick action buttons">
          {quickActions.map((action, index) => (
            <ActionCard
              key={index}
              title={action.title}
              description={action.description}
              icon={action.icon}
              variant={action.variant}
              onClick={action.action}
              className="min-h-[140px] sm:min-h-[160px] touch-target-lg"
              aria-label={`${action.title}: ${action.description}`}
            />
          ))}
        </ResponsiveGrid>
      </section>
    </ResponsiveContainer>
  );
};

export default Dashboard;
