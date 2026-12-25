import React from 'react';

/** How a member would see it. Only a likeness: the app draws its own screen. */
const PhonePreview: React.FC<{ title: string; label: string; children: React.ReactNode }> = ({ title, label, children }) => (
  <aside className="mcc-phone" aria-label={label}>
    <h3>{title}</h3>
    {children}
  </aside>
);

export default PhonePreview;
