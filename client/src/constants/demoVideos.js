// client/src/constants/demoVideos.js
// ------------------------------------------------------------
// Update the YouTube links below whenever the demo videos change.
// This is the only place the URLs live.
// ------------------------------------------------------------
export const DEMO_VIDEOS = {
  canvaCampaign: "https://www.youtube.com/watch?v=0uNYNUyzkvQ&t=6s",
  textCampaign: "https://www.youtube.com/watch?v=yMzMBQMAO7M",
  emailVerification: "https://www.youtube.com/watch?v=BmmtPsEk-8o", 
  pricingPlans: "https://www.youtube.com/watch?v=yMzMBQMAO7M&pp=0gcJCUcIAYcqIYzv",
  authDemo: "https://www.youtube.com/watch?v=GiSdCrESqvc",
};

// Opens a demo video in a new tab. Does nothing if the URL is empty.
export const openDemoVideo = (url) => {
  if (!url) return;
  window.open(url, "_blank", "noopener,noreferrer");
};