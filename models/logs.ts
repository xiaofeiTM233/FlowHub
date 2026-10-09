// models/logs.ts
import mongoose from 'mongoose';

const logSchema = new mongoose.Schema({
  post_id: { type: String },
  aid: { type: String },
  platform: { type: String },
  status: { type: String },
  message: { type: String },
  duration: { type: Number }
}, {
  timestamps: true,
  versionKey: false
});

const Log = mongoose.models.Log || mongoose.model('Log', logSchema);

export default Log;
