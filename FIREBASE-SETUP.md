# Firebase setup — what Isaiah does (Google account needed)

Everything else is built. These steps connect the real AI. Do them in order;
each takes a few minutes. No card, no billing — Spark plan only.

## 1. Create the Firebase project

1. Go to https://console.firebase.google.com/ and sign in with your Google account.
2. Click **Add project** (or **Create a project**).
3. Project name: `probe-home-check` (any name works; write down the Project ID it shows).
4. When asked about Google Analytics: **leave it off** (not needed).
5. Click **Create project**, wait, click **Continue**.

## 2. Register the web app and copy the config

1. In the project, click the **</> (Web)** icon to add a web app.
2. App nickname: `probe-home-check-web`.
3. Do NOT tick "Also set up Firebase Hosting" here (hosting is set up later from the command line).
4. Click **Register app**. Firebase shows a config object — copy these values:
   `apiKey`, `authDomain`, `projectId`, `storageBucket`,
   `messagingSenderId`, `appId`.
5. Send them to Everest (paste the whole config block in chat — it is a
   **public client config, not a secret key**, but send it privately anyway).
   Everest puts them in `.env` (gitignored, never committed).

## 3. Enable AI Logic (Gemini Developer API)

1. In the Firebase console, go to **AI Services > AI Logic** (left menu, under
   "Build").
2. Click **Get started**.
3. When asked to choose a Gemini API provider, select **Gemini Developer API**
   ("get started quickly at no cost").
4. Finish the workflow. This automatically enforces **App Check for AI Logic**.

## 4. App Check — reCAPTCHA Enterprise (Fraud Defense)

**reCAPTCHA v3 Classic is deprecated** (new Classic keys no longer allowed
since Q3 2024) and the Firebase console rejects Classic secret keys — the
field is disabled with the banner "Please use Google Cloud Fraud Defense
instead". Use the Enterprise provider:

1. In the Google Cloud console for this project, create a reCAPTCHA
   Enterprise (Fraud Defense) site key: score-based, domains `localhost`
   and later the hosting domain. Free tier is 10,000 assessments/month;
   no billing is needed at that level — if any screen asks for a card,
   stop, it is the wrong screen.
2. Go to **Security > App Check** (left menu).
3. Click the **Apps** tab, find the web app, click **Register** (or the
   overflow menu → **Register**).
4. Choose **Fraud Defense (formerly reCAPTCHA Enterprise)** and enter the
   Enterprise site key.
5. Copy the **site key** and send it to Everest with the config.
6. For local development, Everest will also need a **debug token**: when the
   app runs on localhost it prints `AppCheck debug token: "..."` in the
   browser console. Send that token to Everest once, and Everest registers it
   in the console under **App Check > Apps > Manage debug tokens**.

## 5. Enable Anonymous auth + Firestore

1. Go to **Build > Authentication > Sign-in method**, enable **Anonymous**.
2. Go to **Build > Firestore Database**, click **Create database**.
3. Start in **production mode**, pick any location (e.g. `eur3`).
4. Rules (Everest will set these — paste into the Rules tab):
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null
           && request.auth.uid == userId;
       }
       match /reports/{reportId} {
         allow read: if true;
         allow write: if request.auth != null;
       }
     }
   }
   ```
   (`reports` is the public read-only share link; it holds report text + observation JSON only, never a photo.)

## 6. Hosting (Everest does this once the config is in)

Everest runs `firebase init hosting` + `firebase deploy` from the project
folder and gives you the live URL. The hosted domain then needs adding to
App Check authorized domains — Everest does that step and tells you if it
needs anything from you.

## Checklist to send Everest

- [ ] Firebase config block (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId)
- [ ] reCAPTCHA Enterprise (Fraud Defense) site key
- [ ] App Check debug token from the localhost console (after Everest starts the dev server — he will ask for it)

## If anything asks for billing

Stop and tell Everest. Nothing in this build needs billing: Spark plan,
Gemini Developer API free tier, anonymous auth, Firestore only. If a screen
demands a card, it is the wrong screen.
