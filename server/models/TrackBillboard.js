import mongoose from 'mongoose';

const trackBillboardSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      default: '',
      trim: true,
    },
    caption: {
      type: String,
      default: '',
      trim: true,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    publicId: {
      type: String,
      default: null,
    },
    // -1 = auto-distribute evenly between stations; >= 0 = place after that station index
    afterStationIndex: {
      type: Number,
      default: -1,
    },
    side: {
      type: String,
      enum: ['auto', 'left', 'right'],
      default: 'auto',
    },
    order: {
      type: Number,
      default: 0,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { collection: 'track_billboards' }
);

const TrackBillboard = mongoose.model('TrackBillboard', trackBillboardSchema);
export default TrackBillboard;
