import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { ErrorBoundary } from './ui';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>);
// si todo carga bien, permitir otra recarga automática en el futuro
setTimeout(() => sessionStorage.removeItem('aulachat.reloaded'), 10000);
