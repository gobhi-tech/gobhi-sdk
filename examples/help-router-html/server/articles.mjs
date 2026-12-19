/** The help center. The server returns these bodies verbatim, so the agent only picks an article and never writes policy. */
export const ARTICLES = [
  {
    id: "reset-password",
    title: "Reset your password",
    body: "Open the sign-in page and choose Forgot password. Enter your account email and we send a reset link that stays valid for 30 minutes. If the email does not arrive, check spam and try again.",
  },
  {
    id: "change-email",
    title: "Change your account email",
    body: "Go to Settings, then Profile, and choose Change email. We send a confirmation link to the new address. Your sign-in email changes after you open that link.",
  },
  {
    id: "refund-policy",
    title: "Refunds and cancellations",
    body: "Monthly plans can be cancelled at any time and stay active until the end of the billing period. Annual plans are refundable within 14 days of purchase. Contact support from the billing page to request a refund.",
  },
  {
    id: "invoices",
    title: "Download invoices and update billing details",
    body: "Open Billing, then Invoices to download any past invoice as a PDF. Choose Billing details to change the company name, address, or tax ID. New details apply to future invoices only.",
  },
  {
    id: "add-teammate",
    title: "Invite a teammate",
    body: "Owners and admins can invite people from Settings, then Team. Enter their email and choose a role. The invite expires after 7 days and can be resent at any time.",
  },
  {
    id: "export-data",
    title: "Export your data",
    body: "Open Settings, then Data, and choose Export. We email a download link with your projects and files as a ZIP. Large exports can take up to an hour.",
  },
  {
    id: "delete-account",
    title: "Delete your account",
    body: "Owners can delete the account from Settings, then Danger zone. Deletion removes all projects and files after a 30 day grace period. Export your data first, because deletion cannot be undone after the grace period.",
  },
  {
    id: "api-keys",
    title: "Create and rotate API keys",
    body: "Open Settings, then API keys, and choose Create key. Copy the key right away because it is shown once. To rotate a key, create a new one, update your app, and then revoke the old key.",
  },
];
