import mongoose from 'mongoose';

const mongoUri = process.env.MONGO_URI;
if (!mongoUri) {
  throw new Error('Set MONGO_URI to the database to inspect or clean.');
}

const apply = process.argv.includes('--apply');
const confirmDb = process.argv
  .find((argument) => argument.startsWith('--confirm-db='))
  ?.slice('--confirm-db='.length);

await mongoose.connect(mongoUri);

try {
  const dbName = mongoose.connection.name;
  const NotificationSetting = mongoose.model(
    'NotificationSetting',
    new mongoose.Schema({}, { strict: false }),
  );
  const Event = mongoose.model('Event', new mongoose.Schema({}, { strict: false }));
  const settings = NotificationSetting.collection;
  const events = Event.collection;
  const eventReminderFilter = {
    $or: [{ reminders: { $exists: true } }, { notifiedOccurrences: { $exists: true } }],
  };

  const [settingsCount, eventsCount] = await Promise.all([
    settings.countDocuments({}),
    events.countDocuments(eventReminderFilter),
  ]);

  console.log(
    `Database "${dbName}": ${settingsCount} notification setting(s), ${eventsCount} event(s) with reminder metadata.`,
  );

  if (!apply) {
    console.log('Dry run only. No data was changed.');
    process.exitCode = 0;
  } else {
    if (!confirmDb || confirmDb !== dbName) {
      throw new Error(
        `To apply, pass --confirm-db=${dbName} exactly. No data was changed.`,
      );
    }

    const [settingsResult, eventsResult] = await Promise.all([
      settings.deleteMany({}),
      events.updateMany(eventReminderFilter, {
        $unset: { reminders: '', notifiedOccurrences: '' },
      }),
    ]);

    const [remainingSettings, remainingEvents] = await Promise.all([
      settings.countDocuments({}),
      events.countDocuments(eventReminderFilter),
    ]);

    if (remainingSettings !== 0 || remainingEvents !== 0) {
      throw new Error(
        `Cleanup incomplete: ${remainingSettings} notification setting(s) and ${remainingEvents} event(s) still match.`,
      );
    }

    console.log(
      `Cleanup complete: deleted ${settingsResult.deletedCount} notification setting(s); removed reminder metadata from ${eventsResult.modifiedCount} event(s).`,
    );
  }
} finally {
  await mongoose.disconnect();
}
