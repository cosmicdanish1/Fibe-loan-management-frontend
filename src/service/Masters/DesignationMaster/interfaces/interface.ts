export interface DesignationData {
  code: string;
  name: string;
  level: string;
}

/** A designation as listed: how many members hold it comes from the server. */
export interface DesignationRow extends DesignationData {
  memberCount: number;
}

export interface Notice {
  type: 'success' | 'error' | 'info';
  text: string;
}

export interface DesignationHookReturn {
  formData: DesignationData;
  designations: DesignationRow[];
  isExisting: boolean;
  loading: boolean;
  saving: boolean;
  notice: Notice | null;
  dismissNotice: () => void;
  query: string;
  setQuery: (value: string) => void;
  handleChange: (field: keyof DesignationData, value: string) => void;
  /** Enter in the code box: load the designation with that code if there is one. */
  loadByCode: (code: string) => void;
  editDesignation: (d: DesignationData) => void;
  deleteDesignation: (code: string) => void;
  handleSave: () => void;
  handleCancel: () => void;
  handleExit: () => void;
}
