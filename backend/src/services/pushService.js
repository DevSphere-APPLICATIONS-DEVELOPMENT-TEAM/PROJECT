const webpush = require('web-push');
const PushSubscription = require('../models/PushSubscription');

const getPublicKey = () => process.env.VAPID_PUBLIC_KEY || '';

// Never throws: a failed alert must not fail the booking request.
const notifyUser = async (userId, payload) => {
  try {
    const publicKey = getPublicKey();
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) return;
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', publicKey, privateKey);

    const subscriptions = await PushSubscription.find({ userId }).lean();
    await Promise.all(subscriptions.map(async ({ _id, endpoint, keys }) => {
      try {
        await webpush.sendNotification({ endpoint, keys }, JSON.stringify(payload), { TTL: 3600, timeout: 10000 });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) await PushSubscription.deleteOne({ _id });
        else console.error('Push notification failed:', error.message);
      }
    }));
  } catch (error) {
    console.error('Push notification failed:', error.message);
  }
};

module.exports = { getPublicKey, notifyUser };
