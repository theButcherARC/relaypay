import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

// Animated accordion (Part 2, pattern 2.3.5): height animates over ~240ms
// via the grid-rows technique, content fades in during the second half, the
// chevron rotates 180 degrees in the same duration. Totals and critical
// amounts never live inside an accordion; this is for rules, members and
// grouped detail only.
export default function Accordion({ title, meta = null, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`accordion${open ? ' open' : ''}`}>
      <button type="button" className="accordion-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="accordion-title">{title}</span>
        {meta}
        <ChevronDown size={16} className="accordion-chevron" />
      </button>
      <div className="accordion-body">
        <div className="accordion-inner">{children}</div>
      </div>
    </div>
  );
}
