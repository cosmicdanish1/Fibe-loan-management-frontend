import { tLabel } from '../../i18n';

export interface MenuItem {
  title: string;
  action?: string;
  shortcut?: string;
  submenu?: MenuItem[];
}

export interface NavItem {
  id: string;
  title: string;
  items: MenuItem[];
  action?: string;
}

export const navConfig: NavItem[] = [
  {
    id: 'file',
    title: tLabel('File'),
    items: [
      { title: tLabel('Save'), shortcut: 'Ctrl+S', action: 'SAVE' },
      { title: tLabel('Cancel'), shortcut: 'Ctrl+C', action: 'CANCEL' },
      { title: tLabel('Delete'), shortcut: 'Ctrl+D', action: 'DELETE' },
      { title: tLabel('Refresh'), shortcut: 'Ctrl+R', action: 'REFRESH' },
      { title: tLabel('Print'), shortcut: 'Ctrl+P', action: 'PRINT' },
      { title: tLabel('Find'), shortcut: 'Ctrl+F', action: 'FIND' },
      { title: tLabel('Exit'), shortcut: 'Ctrl+X', action: 'EXIT' },
    ],
  },
  {
    id: 'admin',
    title: tLabel('Administration'),
    items: [
      {
        title: tLabel('Loan'),
        submenu: [
          { title: tLabel('Loan Application'), action: 'LOAN_APP' },
          { title: tLabel('Change Loan Surety'), action: 'CHANGE_LOAN_SURETY' },
          { title: tLabel('Interest Calculation / Posting'), action: 'INTEREST_CALC_POST' },
        ]
      },
      { title: tLabel('DayEnd'), action: 'DAY_END' },
      { title: tLabel('Interest Calculation'), action: 'INTEREST_CALC' },
      { title: tLabel('Group Insurance'), action: 'GROUP_INSURANCE' },
      { title: tLabel('Deposite/Loan Slab'), action: 'DEPOSIT_LOAN_SLAB' },
      { title: tLabel('Head Addition / Modification'), action: 'HEAD_ADD_MOD' },
      { title: tLabel('Head Opening Balance'), action: 'HEAD_OPEN_BAL' },

      {
        title: tLabel('Security'),
        submenu: [
          { title: tLabel('Create / Modify Users'), action: 'USER_MANAGEMENT' },
          { title: tLabel('Configure UserLevel Default Rights'), action: 'ROLE_MANAGEMENT' },
          { title: tLabel('Change Password'), action: 'CHANGE_PASSWORD' },
          { title: tLabel('LogOut User'), action: 'LOGOUT_USER' },
          { title: tLabel('Two-Factor & Approvals'), action: 'TWOFA_SETTINGS' },
          { title: tLabel('Mobile Control Center'), action: 'MOBILE_CONTROL_CENTER' },
          { title: tLabel('Staff Phones'), action: 'STAFF_PHONES' },
        ]
      },
      {
        title: tLabel('Financial Year'),
        submenu: [
          { title: '1 ' + tLabel('Transfer Entries For Closing'), action: 'FIN_YEAR_TRANSFER' },
          { title: '2 ' + tLabel('Financial Year Closing'), action: 'FIN_YEAR_CLOSING' },
          { title: '3 ' + tLabel('Balance Transfer'), action: 'FIN_YEAR_BALANCE_TRANSFER' },
          { title: '4 ' + tLabel('P and L Year End Process'), action: 'FIN_YEAR_PL_PROCESS' },
        ]
      },
      { title: tLabel('Saakh Score — Member Health'), action: 'SAAKH_SCORE' },
      { title: tLabel('Modify Business Rules'), action: 'MODIFY_BIZ_RULES' },
      { title: tLabel('RD/CD Financial Year Closing'), action: 'RD_FY_CLOSING' },
      { title: tLabel('RD/CD Interest (one member)'), action: 'RD_INTEREST' },
      { title: tLabel('Dividend Calculation'), action: 'DIVIDEND_CALCULATION' },
      { title: tLabel('Dividend Credit'), action: 'DIVIDEND_CREDIT' },
      // ES-967: Demand Print Order, Certificate Parameter Setting and Passbook Parameter Setting
      // are hidden from the menu until the demand print, Share Certificate Printing and
      // Passbook Printing actually read the saved layouts. Routes and code are kept.
      {
        title: tLabel('Certificate Setting and Printing'),
        submenu: [
          { title: tLabel('Share Certificate Printing'), action: 'SHARE_CERT_PRINT' },
        ]
      },
    ]
  },
  {
    id: 'masters',
    title: tLabel('Masters'),
    items: [
      { title: tLabel('Member Master'), action: 'MEMBER_MASTER' },
      { title: tLabel('Member Status (Retired / Inactive)'), action: 'MEMBER_STATUS' },
      { title: tLabel('Signature Scanning'), action: 'SIGNATURE_SCANNING' },
      { title: tLabel('Saving A/c Opening'), action: 'SAVING_AC_OPENING' },
      { title: tLabel('Wing / Office Master'), action: 'WING_OFFICE_MASTER' },
      { title: tLabel('Modify Member Balance'), action: 'MODIFY_MEMBER_BAL' },
      { title: tLabel('RD/CD Member Setup'), action: 'RD_MEMBER_SETUP' },
      { title: tLabel('RD/CD Withdrawal'), action: 'RD_WITHDRAWAL' },
      { title: tLabel('RD/CD Repayment'), action: 'RD_REPAYMENT' },
      { title: tLabel('Cast Category'), action: 'CAST_CATEGORY' },
      { title: tLabel('Designation Master'), action: 'DESIGNATION_MASTER' },
      // Hidden: legacy Data Entry windows not used in current app
      // {
      //   title: 'Data Entry',
      //   submenu: [
      //     { title: 'FD/RD/SB Entry', action: 'FD_RD_SB_ENTRY' },
      //     { title: 'Loan Entry', action: 'LOAN_ENTRY' },
      //   ]
      // },
    ]
  },
  {
    id: 'transaction',
    title: tLabel('Transaction'),
    items: [
      {
        title: tLabel('Receipt & Payment'),
        submenu: [
          { title: tLabel('Payment Voucher Creation'), action: 'RECEIPT_PAYMENT_VOUCHER_CREATION' },
          { title: tLabel('Voucher Payment'), action: 'VOUCHER_PAYMENT' },
          { title: tLabel('Receipt'), action: 'RECEIPT_PAYMENT' },
          { title: tLabel('Dividend Payment'), action: 'RECEIPT_DIVIDEND_PAYMENT' },
        ]
      },
      { title: tLabel('Saving [Receipt -- Payment]'), action: 'SAVING_RECEIPT_PAYMENT' },
      { title: tLabel('Journal / Transfer Entry'), action: 'JOURNAL_TRANSFER_ENTRY' },
      { title: tLabel('Loan Payment'), action: 'LOAN_PAYMENT' },
      { title: tLabel('NR Repayment'), action: 'LOAN_REPAYMENT' },
      { title: tLabel('Loan Early Closure'), action: 'LOAN_EARLY_CLOSURE' },
      { title: tLabel('Loan Re-agreement'), action: 'LOAN_REAGREEMENT' },
      { title: tLabel('RD/CD Transaction'), action: 'COMPULSORY_DEPOSIT_TRANSACTION' },
      { title: tLabel('RD/CD Transaction Legacy'), action: 'COMPULSORY_DEPOSIT_LEGACY' },
      { title: tLabel('Member Balance Transfer'), action: 'MEMBER_BALANCE_TRANSFER' },
      { title: tLabel('Pass Transactions'), action: 'PASS_TRANSACTIONS' },
      {
        title: tLabel('Demand / Recovery List'),
        submenu: [
          { title: tLabel('Import Demand List'), action: 'IMPORT_DEMAND_LIST' },
          { title: tLabel('Generate'), action: 'GENERATE' },
          { title: tLabel('Updation / Ledger Posting'), action: 'UPDATION_LEDGER_POSTING' },
          { title: tLabel('Print Members Demand List'), action: 'PRINT_MEMBERS_DEMAND_LIST' },
          { title: tLabel('Change Member Office'), action: 'CHANGE_MEMBER_OFFICE' },
          { title: tLabel('Modify Short Recovery'), action: 'MODIFY_SHORT_RECOVERY' },
        ]
      },
    ]
  },
  {
    id: 'reports',
    title: tLabel('Reports'),
    items: [
      {
        title: '1. ' + tLabel('Daily'),
        submenu: [
          { title: '1.1 ' + tLabel('Cash-Book (Receiptwise Rough)'), action: 'CASH_BOOK_RECEIPTWISE' },
          { title: '1.2 ' + tLabel('Cash-Book'), action: 'CASH_BOOK' },
          { title: '1.3 ' + tLabel('Day-Book'), action: 'DAY_BOOK' },
          { title: '1.4 ' + tLabel('Day-Book [CD]'), action: 'DAY_BOOK_CD' },
          { title: '1.5 ' + tLabel('Consolidation Of Daily A/c'), action: 'CONSOLIDATION_DAILY_AC' },
        ]
      },
      { title: '2. ' + tLabel('Member Ledger Report'), action: 'MEMBER_LEDGER_REPORT' },
      { title: '3. ' + tLabel('General Ledger'), action: 'GENERAL_LEDGER' },
      {
        title: '4. ' + tLabel('Monthly'),
        submenu: [
          {
            title: '4.1 ' + tLabel('Print Vouchers'),
            submenu: [
              { title: '4.1.1 ' + tLabel('Receipt/Payment Voucher'), action: 'RECEIPT_PAYMENT_VOUCHER' },
              { title: '4.1.2. ' + tLabel('Journal/Transfer Voucher'), action: 'JOURNAL_TRANSFER_VOUCHER' },
            ]
          },
          { title: '4.2 ' + tLabel('Cash Book Monthly'), action: 'CASH_BOOK_MONTHLY' },
          { title: '4.3 ' + tLabel('Detail Ledger'), action: 'DETAIL_LEDGER' },
          { title: '4.4 ' + tLabel('Bank Detail Ledger'), action: 'BANK_DETAIL_LEDGER' },
          { title: '4.5 ' + tLabel('Defaulter List'), action: 'DEFAULTER_LIST' },
          { title: '4.6 ' + tLabel('New Loan Disbursed'), action: 'NEW_LOAN_DISBURSED' },
          { title: '4.7 ' + tLabel('Member Loan Ledger'), action: 'MEMBER_LOAN_LEDGER' },
          { title: '4.8 ' + tLabel('Loan Account Statement'), action: 'LOAN_ACCOUNT_STATEMENT' },
        ]
      },
      {
        title: '5. ' + tLabel('Yearly'),
        submenu: [
          { title: '5.1 ' + tLabel('P & L/ Balance Sheet'), action: 'P_L_BALANCE_SHEET' },
          {
            title: '5.2 ' + tLabel('Members List'),
            submenu: [
              { title: '5.2.1 ' + tLabel('Voters/Withdrawl List'), action: 'VOTERS_WITHDRAWL_LIST' },
            ]
          },
          {
            title: '5.3 ' + tLabel('Interest List'),
            submenu: [
              { title: '5.3.1 ' + tLabel('Dividend Report'), action: 'DIVIDEND_REPORT' },
              { title: '5.3.2 ' + tLabel('Dividend Paid'), action: 'DIVIDEND_PAID' },
              { title: '5.3.3 ' + tLabel('Int. List CD/MD/SHRt'), action: 'INT_LIST_CD_MD_SHRt' },
              { title: '5.3.4 ' + tLabel('Dividend Warrant'), action: 'DIVIDEND_WARRANT' },
            ]
          },
          { title: '5.5 ' + tLabel('Member Loan Detail'), action: 'MEMBER_LOAN_DETAIL' },
          { title: '5.6 ' + tLabel('Share Warrent Printing'), action: 'SHARE_WARRANT_PRINTING' },
          { title: '5.7 ' + tLabel('Annual Member Statement'), action: 'ANNUAL_MEMBER_STATEMENT' },
          { title: '5.8 ' + tLabel('Yearly Member Statement'), action: 'YEARLY_MEMBER_STATEMENT' },
          { title: '5.9 ' + tLabel('Member Ledger'), action: 'MEMBER_LEDGER' },
          { title: '5.10 ' + tLabel('Member Statement'), action: 'MEMBER_STATEMENT' },
        ]
      },
      { title: '6. ' + tLabel('Member Detail Ledger'), action: 'MEMBER_DETAIL_LEDGER' },
      { title: '7. ' + tLabel('Jotting Report'), action: 'JOTTING_REPORT' },
      { title: '8. ' + tLabel('Account Balance'), action: 'ACCOUNT_BALANCE' },
      {
        title: '9. ' + tLabel('Member Statement'),
        submenu: [
          { title: '9.1 ' + tLabel('Saving Statement'), action: 'SAVING_STATEMENT' },
          { title: '9.2 ' + tLabel('RD/CD Statement'), action: 'RD_STATEMENT' },
          { title: '9.4 ' + tLabel('Member Statement'), action: 'MEMBER_STATEMENT' },
          { title: '9.5 ' + tLabel('New Share Certificate'), action: 'NEW_SHARE_CERTIFICATE' },
          { title: '9.6 ' + tLabel('Interest Certificate'), action: 'INTEREST_CERTIFICATE' },
          { title: '9.7 ' + tLabel('Loan Nil Certificate'), action: 'LOAN_NIL_CERTIFICATE' },
        ]
      },
      { title: '10. ' + tLabel('Surety Register'), action: 'SURETY_REGISTER' },
      { title: '11. ' + tLabel('Deposit Due Date Register'), action: 'DEPOSIT_DUE_DATE_REGISTER' },
      {
        title: '12. ' + tLabel('Account Reports'),
        submenu: [
          { title: '1. ' + tLabel('Account Closing Register'), action: 'ACCOUNT_CLOSING_REGISTER' },
          { title: '3. ' + tLabel('Share Certificate'), action: 'SHARE_CERTIFICATE' },
          { title: '4. ' + tLabel('RD/CD Details'), action: 'RECURRING_DETAILS' },
          { title: '5. ' + tLabel('Recovery Details'), action: 'RECOVERY_DETAILS' },
          { title: '6. ' + tLabel('Loan Contributions Register'), action: 'LOAN_CONTRIBUTIONS_REGISTER' },
          { title: '7. ' + tLabel('Lien Account Information'), action: 'LIEN_ACCOUNT_INFORMATION' },
          { title: '8. ' + tLabel('Loan Consolidation Chain'), action: 'LOAN_CONSOLIDATION_CHAIN' },
          { title: '9. ' + tLabel('Loan Re-agreement History'), action: 'LOAN_REAGREEMENT_HISTORY' },
        ]
      },
      { title: '13. ' + tLabel('Pass Book Printing'), action: 'PASS_BOOK_PRINTING' },
      { title: '14. ' + tLabel('Report Head Order'), action: 'REPORT_HEAD_ORDER' },
      {
        title: tLabel('Report Pro'),
        submenu: [
          { title: tLabel('Legacy Report Workspace'), action: 'REPORT_PRO' },
        ]
      },
    ]
  },
  {
    id: 'utility',
    title: tLabel('Utility'),
    items: [
      { title: tLabel('Premature Information Of Intt. (SB A/c)'), action: 'PREMATURE_SB_AC' },
      { title: tLabel('Calculator'), action: 'CALCULATOR' },
      { title: tLabel('Society Calculator'), action: 'SOCIETY_CALCULATOR' },
      { title: tLabel('Find'), action: 'FIND' },
      { title: tLabel('Member Balance'), action: 'MEMBER_BALANCE' },
      { title: tLabel('Member Complete Detail'), action: 'MEMBER_COMPLETE_DETAIL' },
      { title: tLabel('EMI Chart'), action: 'EMI_CHART' },
      { title: tLabel('Database BackUp'), action: 'DATABASE_BACKUP' },
      { title: tLabel('Update Saving Intt.'), action: 'UPDATE_SAVING_INTT' },
      { title: tLabel('Interest Receivable/Received Statement'), action: 'INTEREST_RECEIVABLE_RECEIVED_STATEMENT' },
      { title: tLabel('Communication Hub'), action: 'COMMUNICATION_HUB' },
      { title: tLabel('Notification Centre'), action: 'NOTIFICATION_CENTRE' },
      { title: tLabel('Support Desk'), action: 'SUPPORT_DESK' },
      { title: tLabel('Society Calendar'), action: 'SOCIETY_CALENDAR' },
      { title: tLabel('Kova AI'), action: 'KOVA_AI' },
      { title: tLabel('System Update'), action: 'SYSTEM_UPDATE' },
    ]
  },
  {
    id: 'help',
    title: tLabel('Help'),
    items: [
      { title: tLabel('About'), action: 'ABOUT' },
      { title: tLabel('Contents ..'), action: 'CONTENTS' },
      { title: tLabel('Replay Tour'), action: 'REPLAY_TOUR' },
      { title: tLabel('How It Works'), action: 'HOW_IT_WORKS' },
      { title: tLabel('Getting Started'), action: 'GETTING_STARTED' },
      { title: tLabel("What's New"), action: 'WHATS_NEW' },
    ]
  },
  {
    id: 'exit',
    title: tLabel('Exit'),
    items: [],
    action: 'EXIT'
  },
  {
    id: 'settings',
    title: tLabel('Settings'),
    items: [],
    action: 'SETTINGS'
  }
];
