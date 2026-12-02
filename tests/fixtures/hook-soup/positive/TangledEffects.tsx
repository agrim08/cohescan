import { useState, useEffect } from 'react';

export function TangledEffects({ userId, orgId }: { userId: string; orgId: string }) {
  const [profile, setProfile] = useState('');
  const [theme, setTheme] = useState('light');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [badgeCount, setBadgeCount] = useState(0);

  useEffect(() => {
    setProfile(userId);
  }, [userId]);

  useEffect(() => {
    setTheme(orgId === 'dark' ? 'dark' : 'light');
  }, [orgId]);

  useEffect(() => {
    setSidebarOpen(theme === 'dark');
  }, [theme]);

  useEffect(() => {
    setBadgeCount(profile.length);
  }, [profile]);

  useEffect(() => {
    document.title = String(sidebarOpen);
  }, [sidebarOpen]);

  return <div>{profile}-{theme}-{String(sidebarOpen)}-{badgeCount}</div>;
}
