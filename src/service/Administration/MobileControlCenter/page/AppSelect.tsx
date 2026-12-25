import React from 'react';
import { Select } from 'antd';

/** The app's styled dropdown, in place of the browser's own list. */
const AppSelect: React.FC<{ id: string; value: string; onChange: (v: string) => void; options: Array<[string, string]>; width?: number }> = ({ id, value, onChange, options, width = 180 }) => (
  <Select id={id} className="aw-select" popupClassName="aw-select-popup" style={{ width, display: 'flex', height: 40 }} value={value} onChange={onChange}
    popupMatchSelectWidth={false} options={options.map(([v, label]) => ({ value: v, label }))} />
);

export default AppSelect;
