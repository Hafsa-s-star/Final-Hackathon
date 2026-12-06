import counterModel from "../models/counter.model.js";

export async function nextSequence(name, session) {
  const counter = await counterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { sequence: 1 } },
    { new: true, upsert: true, session },
  );
  return counter.sequence;
}
