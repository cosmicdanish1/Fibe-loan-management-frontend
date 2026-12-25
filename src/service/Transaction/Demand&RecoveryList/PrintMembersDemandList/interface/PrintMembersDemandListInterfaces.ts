// interface/PrintMembersDemandListInterfaces.ts

export interface DemandPrintFormData {
    division: string;
    branch: string;
    month: string;
    year: string;
    sortBy: string;
    outputType: 'Screen' | 'Printer';
    printBalance: boolean;
    printEmpNo: boolean;
    printPrevBalance: boolean;
}

export interface DivisionOption {
    id: string;
    name: string;
}

export interface BranchOption {
    officeId: string;
    officeName: string;
}

export interface PrintMembersDemandListHookReturn {
    formData: DemandPrintFormData;
    updateField: (field: keyof DemandPrintFormData, value: any) => void;
    handlePrint: () => void;
    handleExport: () => void;
    /** 'print' or 'export' while the list is being read from the server */
    busy: 'print' | 'export' | null;
    /** the list on screen (Output = Screen) */
    preview: string | null;
    handleReset: () => void;
    handleExit: () => void;
    divisions: DivisionOption[];
    branches: BranchOption[];
}
