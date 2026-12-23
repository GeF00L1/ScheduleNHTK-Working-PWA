import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/linear.css';
import './styles/campus.css';
import { NhtkSchedulePwaApp } from './ui/App';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root not found');
}

createRoot(container).render(
  <StrictMode>
    <NhtkSchedulePwaApp />
  </StrictMode>,
);
