// Public settings only. Credentials belong in Worker secrets.
const localPreview = typeof location !== 'undefined' && ['localhost', '127.0.0.1'].includes(location.hostname);
export const ACTIVITY = {
  endpoint: localPreview ? '/v1/activity' : 'https://matthew-portfolio-activity.matthew-portfolio.workers.dev/v1/activity',
  finalsProfile: 'https://finals.id/player/Girbaud%238191',
};
