import React from 'react';
import { Check } from 'lucide-react';

// Compact flow position line (Wise 4.1): current step in teal, finished
// steps with a check, no progress bar and no coloured circles.
// steps: [{ label, state: 'done' | 'current' | 'todo' }]
export default function StepIndicator({ steps }) {
  return (
    <div className="step-indicator" aria-label="Flow progress">
      {steps.map((s, i) => (
        <React.Fragment key={s.label}>
          {i > 0 && <span className="step-sep">·</span>}
          <span className={`step-item ${s.state}`}>
            {s.state === 'done'
              ? <Check size={13} />
              : <span className="step-dot-marker" />}
            {s.label}
          </span>
        </React.Fragment>
      ))}
    </div>
  );
}
