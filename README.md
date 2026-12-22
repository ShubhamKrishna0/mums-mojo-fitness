# Mum's Mojo Fitness

A fitness and wellness community web app for discovering events, managing family RSVPs, booking tickets, and sharing resources. Organizers can manage capacity, waitlists, attendance, and notifications.

## My contributions

- Redesigned the events experience and improved the RSVP and booking flows.
- Improved SMS delivery with retries, quiet hours, and isolation from other notification channels.
- Built the partner flyer lightbox, with full-size viewing, zoom, and keyboard controls on the home and sponsors pages.

I developed the original application with Vikas Agarwal as **Moms Fitness Mojo**. This portfolio version includes the latest shared `main` and my partner flyer update.

## Run locally

The app uses React, TypeScript, Vite, Firebase Cloud Functions, Firestore, and Storage. Use Node.js 22 and a JDK for the Firebase emulators.

```sh
npm ci
npm ci --prefix functions
npm run build --prefix functions
cp .env.example .env.local
npm run emulators
```

In a second terminal, run `npm run dev` and open the local URL printed by Vite. The emulator project starts with an empty database.

For a hosted setup, configure your Firebase web app in `.env.local` and set `VITE_USE_EMULATORS=false`. Set `APP_ORIGIN` to the hosted web origin in the Functions environment. Payments, SMS, and email require provider credentials for your own test accounts. To enable Zelle checkout, configure the recipient and the receipt email and QR settings.

## Build and test

```sh
npm run build
npm run test:run
npm run build --prefix functions
npm test --prefix functions
npm run test:rules
```
