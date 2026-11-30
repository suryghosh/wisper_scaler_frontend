# JanVaani — Voice-First Civic Services

An accessible, multilingual civic grievance reporting and department operations portal built with TanStack Start, React, Vite, and browser-side IndexedDB + `localStorage` persistence.

## Features

- **Citizen Portal**: Sign up / sign in, report civic issues by voice or text in Tamil, Malayalam, Hindi, or English, review and confirm details before registration, and track live status updates.
- **Department Admin Portal**: Role- and department-scoped authentication across departments (`All Departments - Admin`, `Municipal Sanitation`, `Water Supply & Drainage`, `Roads & PWD`, `Electricity Board`, `Public Health`), analytics charts, searchable grievance queue, and audit trail updates.
- **Browser Database Sync**: IndexedDB (`janvaani-db`) backed by synchronized `localStorage` and cross-tab storage events.

## Development

```sh
npm install
npm run dev
```

## Verification

```sh
npm test
npm run lint
npm run build
```
