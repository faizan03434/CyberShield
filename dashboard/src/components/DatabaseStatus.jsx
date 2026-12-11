/**
 * DatabaseStatus — Shows database connection status badge
 * Green badge when connected, Red when disconnected
 */
import { useState, useEffect } from 'react';

export default function DatabaseStatus() {
  const [isConnected, setIsConnected] = useState(true);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    // Check database status on mount and every 10 seconds
    checkDatabase();
    const interval = setInterval(checkDatabase, 10000);
    return () => clearInterval(interval);
  }, []);

  async function checkDatabase() {
    setIsChecking(true);
    try {
      const token = localStorage.getItem('cs_token');
      const headers = token ? { 'Authorization': `Bearer ${token}` } : {};
      
      const res = await fetch('/api/stats/hourly', { headers });
      setIsConnected(res.ok || res.status === 404); // 404 means API working, just no data
    } catch (error) {
      setIsConnected(false);
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div style={{
      ...styles.badge,
      backgroundColor: isConnected ? '#10b981' : '#ef4444',
      opacity: isChecking ? 0.7 : 1,
    }}>
      <span style={styles.dot}>●</span>
      <span style={styles.text}>
        {isConnected ? 'DB Connected' : 'DB Disconnected'}
      </span>
    </div>
  );
}

const styles = {
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '0.35rem 0.85rem',
    borderRadius: 20,
    fontSize: '0.8rem',
    fontWeight: 600,
    color: 'white',
    transition: 'all 0.3s ease',
    boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
  },
  dot: {
    fontSize: '0.6rem',
    animation: 'pulse 2s infinite',
  },
  text: {
    letterSpacing: '0.02em',
  },
};
