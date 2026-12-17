# Invoice App

A modern, responsive invoice management application built with React and Firebase. Create, manage, and track invoices with ease.

![Invoice App](https://img.shields.io/badge/React-19+-blue) ![Firebase](https://img.shields.io/badge/Firebase-v11-orange) ![Vite](https://img.shields.io/badge/Vite-6+-purple)

## Features

- **Authentication**: Secure login and registration
- **Invoice Management**: Create, edit, delete, and view invoices
- **Quote Management**: Create quotes and convert them to invoices
- **Client Management**: Add and manage clients with multiple labeled building/mailing addresses and email contacts
- **Saved Items**: Add/edit reusable descriptions, prices, and tax rates from the Items navigation link
- **Invoice Number Suggestions**: Suggest the next saved number while preserving prefixes and zero padding; manual entry remains available
- **Business Profile & Letterhead**: Save your business details once and add a logo or a full letterhead image (plus an optional footer image) that prints on every PDF; set default currency, payment terms, tax rate, payment instructions, and notes
- **Payment Tracking**: Record deposits and part payments, see the balance due, or mark invoices paid/unpaid in one click; unpaid invoices past their due date show as overdue
- **Discounts & Deposits**: Percent or fixed discounts (taken off before tax) and deposit requests on quotes and invoices
- **Unique Numbering**: Invoice and quote numbers can't be reused
- **Quote Conversion**: Converting a quote creates a new invoice dated today (due date from your payment terms) and keeps the quote linked to it
- **Repeating Invoices**: Repeat any invoice weekly, every 2 weeks, monthly, quarterly, or yearly; due copies are created with the next number when you open the app
- **Reports & Export**: Invoiced, collected, tax, and outstanding by month and by client, with invoice and payment CSV exports for your accountant
- **Works Offline**: Data is cached on the device; changes made without signal sync when you reconnect
- **PDF Export**: Compact text-based PDFs with your letterhead, a PAID stamp on paid invoices, and multi-currency amounts
- **Modern UI**: Clean, professional interface with Tailwind CSS
- **Responsive**: Works great on desktop and mobile
- **Firebase Integration**: Real-time data sync

## Getting Started

### Prerequisites
- Node.js 18+ 
- Firebase CLI (`npm install -g firebase-tools`)
- Git

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd invoice-app
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up Firebase**
   ```bash
   firebase login
   firebase use --add  # Select your Firebase project
   ```

4. **Environment Setup**
   - Copy `.env.example` to `.env`
   - Add your Firebase configuration

### Development

## 🚀 Available Tasks & Scripts

### VS Code Tasks (Ctrl+Shift+P → "Tasks: Run Task")

- **🚀 Start Development Environment** - Runs both client and Firebase emulators in parallel
- **Start Client (Vite Dev Server)** - Starts only the React development server
- **Start Firebase Emulators** - Starts only Firebase emulators
- **Build Production** - Creates production build
- **Preview Production Build** - Previews production build locally
- **Deploy to Firebase** - Builds and deploys to Firebase hosting
- **Lint Code** - Runs ESLint code analysis

### NPM Scripts

```bash
# Development
npm run dev                 # Start Vite dev server (client only)
npm run start:client        # Same as dev
npm run start:emulators     # Start Firebase emulators only
npm run start:dev           # 🔥 Start BOTH client and emulators

# Production
npm run build              # Build for production
npm run preview            # Preview production build
npm run deploy             # Build and deploy hosting + Firestore rules manually (pushes to main deploy hosting via GitHub Actions, using the VITE_FIREBASE_* repository secrets)

# Code Quality
npm run lint               # Run ESLint
npm test                   # Run totals, numbering, client details, date, PDF (empty fields, size), delete, and service persistence tests (Firestore mocked in memory)
npm run test:rules         # Check firestore.rules against the live Firebase Rules API (needs `firebase login`); optional path argument tests another rules file

# Utilities
npm run clean              # Clean build artifacts
npm run reinstall          # Clean reinstall of dependencies
```

### Quick Start Options

**Option 1: Using VS Code Tasks (Recommended)**
1. Open VS Code
2. Press `Ctrl+Shift+P`
3. Type "Tasks: Run Task"
4. Select "🚀 Start Development Environment"

**Option 2: Using NPM Scripts**
```bash
npm run start:dev
```

**Option 3: Manual (separate terminals)**
```bash
# Terminal 1 - Client
npm run dev

# Terminal 2 - Firebase Emulators  
npm run start:emulators
```

### Development URLs

- **Client**: http://localhost:5173
- **Firebase Emulator UI**: http://localhost:4000
- **Firestore Emulator**: http://localhost:8080

## Tech Stack

- **Frontend**: React 19.1.0 + Vite 6.3.5
- **Styling**: Tailwind CSS
- **Backend**: Firebase Firestore
- **PDF Generation**: jsPDF (text-based, optimized)
- **Drag & Drop**: @hello-pangea/dnd
- **Routing**: React Router DOM 7.6.2

## Project Structure

```
src/
├── components/          # Reusable components
│   ├── InvoiceForm.jsx     # Invoice/Quote creation form
│   ├── InvoiceTable.jsx    # Invoice list table
│   ├── InvoicePDF.jsx      # PDF template component
│   └── ...
├── pages/              # Page components
│   ├── Dashboard.jsx      # Main dashboard
│   ├── Invoices.jsx       # Invoice management
│   ├── Quotes.jsx         # Quote management
│   └── ...
├── services/           # API services
│   ├── firebase.js        # Firebase configuration
│   ├── InvoiceServices.js  # Invoice CRUD operations
│   └── ...
├── utils/              # Utility functions
│   ├── pdfGenerator.js     # Optimized PDF generation
│   ├── formatters.js       # Data formatting utilities
│   └── ...
├── styles/             # Global styles
└── contexts/           # React contexts
```

## Recent Improvements

- Invoice and quote descriptions wrap in multiline fields, including on mobile. Numeric fields retain zero and partially typed decimal values.
- Clients and Items are available in navigation and have Add buttons. Select a saved client, then choose the building address and email for that document; both remain editable.
- Construction locations are all optional: an invoice can have a job site address, and each line item can have a building and/or unit. New line items start with the building and unit of the item above, so several items for the same unit (or building) don't need re-entering, and one invoice can still span multiple buildings. Views and PDFs show a heading whenever the building/unit changes (items with no building/unit that follow located items appear under "General"). Buildings and units used before for the same client and job site are suggested; job sites are added to the client's saved addresses.
- Save-client and save-item checkboxes are enabled by default on invoice/quote creation and editing. New addresses/emails append to the chosen saved client without replacing its defaults. Uncheck these boxes for one-off details. The document and reusable details save together or not at all.
- New documents reuse the latest saved sender information. Quotes no longer reset entered text on parent re-render.
- Totals are persisted on save and calculated from line items for older documents, including list sorting and dashboard totals. Quotes are excluded from invoice counts and amounts.
- Unpaid invoices past their due date display as overdue automatically (overdue is no longer a stored choice, so moving a due date later clears it). Date-only fields retain their entered calendar day rather than shifting with UTC.
- Number suggestions follow the most recently saved numeric prefix and the highest saved suffix with that prefix. Quotes have a separate suggestion sequence, and conversion assigns the next invoice suggestion. Suggestions are not reservations: concurrent users can choose the same number, deleted invoices do not reserve numbers, and manual duplicate numbers show a warning rather than being blocked.
- Firestore security rules live in `firestore.rules`: each signed-in user can read, edit, and delete only their own invoices, quotes, clients, and items, and cannot reassign a document to another user. Deleting a client keeps its invoices; saving one of those invoices again recreates the client. Delete failures show a plain-language message on the page.
- Blank optional fields (sender/recipient lines, job site, due date, notes) are left out of views and PDFs instead of printing empty labels or lines. Subtotal and tax lines appear only when there is tax.
- PDFs are text-based with stream compression (about 11KB for an 8-page, 120-item invoice).

- ✅ **PDF File Size Optimization**: Reduced from 2-10MB to 50-200KB
- ✅ **Export Consistency**: Standardized PDF output from all export points
- ✅ **Quote-to-Invoice Conversion**: One-click conversion workflow
- ✅ **Status System Cleanup**: Removed unnecessary "draft" status
- ✅ **Development Workflow**: Enhanced VS Code tasks and npm scripts

## Deployment

### Firebase Hosting
```bash
npm run deploy
```

This deploys hosting and `firestore.rules`. GitHub Actions deploys hosting only, so after changing `firestore.rules` run `npm run test:rules` and then `npx firebase deploy --only firestore:rules`.

### Build for Other Platforms
```bash
npm run build
# Built files will be in /dist directory
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run `npm run lint` to check code quality
5. Submit a pull request

## License

MIT
