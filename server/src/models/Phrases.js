import mongoose from 'mongoose';

// Commentary lines the AI wrote for one kind of ball, such as "six off a yorker".
const phrasesSchema = new mongoose.Schema({
  kind: { type: String, required: true, unique: true },
  lines: [String],
}, { versionKey: false });

export const Phrases = mongoose.model('Phrases', phrasesSchema);
