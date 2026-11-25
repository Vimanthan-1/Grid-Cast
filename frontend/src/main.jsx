import React, { StrictMode, Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: "30px", fontFamily: "monospace", color: "#93000A", backgroundColor: "#FFDAD6", minHeight: "100vh" }}>
          <h2 style={{ fontSize: "22px", fontWeight: "bold", marginBottom: "12px" }}>⚠️ GridCast Render Exception</h2>
          <p style={{ marginBottom: "12px", fontSize: "14px" }}>A runtime error prevented this view from rendering:</p>
          <pre style={{ whiteSpace: "pre-wrap", background: "#fff", padding: "16px", borderRadius: "6px", border: "1px solid #BA1A1A" }}>
            {String(this.state.error?.stack || this.state.error)}
          </pre>
          <button 
            onClick={() => window.location.reload()} 
            style={{ marginTop: "16px", padding: "8px 16px", background: "#004435", color: "#fff", border: "none", borderRadius: "4px", cursor: "pointer", fontWeight: "bold" }}
          >
            Reload Application
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
