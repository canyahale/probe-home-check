// The privacy screen — plain language, no legalese. This screen is in the
// demo video.
export default function PrivacyScreen() {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-16">
      <div className="card p-5">
        <h2 className="text-xl font-bold">What leaves this device — and what never does</h2>
        <p className="mt-2 text-sm text-stone-600">
          This app is built so that a photo of the inside of your home stays yours.
          Here is the whole deal, in plain words.
        </p>

        <h3 className="mt-5 font-semibold text-teal-800">Never leaves this device</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li><strong>Your photo.</strong> It is stored in this browser's own storage (IndexedDB) on this device only. It is never uploaded to a server, never put in a database, never sent to the cloud model.</li>
          <li><strong>Your exact location.</strong> The app never asks for it.</li>
        </ul>

        <h3 className="mt-5 font-semibold text-amber-800">Leaves this device, only when you ask for a report</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li><strong>The structured observation</strong> — a few lines of text the on-device model wrote about the photo: the defect type, where it is in the photo, what it looks like, how big it is, and a confidence number. No pixels.</li>
          <li><strong>The line of context you typed</strong> (for example "after heavy rain") — only if you typed one.</li>
          <li>These go to Google's Gemini cloud model to produce the triage report, and the report text comes back.</li>
        </ul>

        <h3 className="mt-5 font-semibold">What is stored, and where</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Photos: on this device only (IndexedDB).</li>
          <li>Spots, observations and reports: on this device, and a copy as text in the app's database so your history works across devices. That copy contains no photo.</li>
          <li>Shared report links: contain the report text and observation only. Anyone with the link sees the findings, never the photo.</li>
          <li>No account, no email, no name. You are signed in anonymously — the app does not know who you are.</li>
        </ul>

        <h3 className="mt-5 font-semibold">How you can check this yourself</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>Every observation shows a badge: <strong>On-device · Gemini Nano</strong>, <strong>Cloud · Gemini</strong> or <strong>Demo</strong>. The badge is read from the actual response, not assumed.</li>
          <li>Turn on airplane mode and take a photo: the observation still works on-device, and the report waits until you are back online. The photo never needed the internet.</li>
        </ul>

        <p className="mt-5 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-500">
          Why the photo can stay local at all: the free plan this app runs on has no photo storage
          on the server — there is nowhere for a photo to go even if the app wanted to send one.
        </p>
      </div>
    </div>
  );
}
