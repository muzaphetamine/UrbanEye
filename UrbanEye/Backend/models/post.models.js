import mongoose , { Schema } from "mongoose";

const postSchema = new Schema(
  {
    title: {
      type: String,
      required: true
    },
    imageUrl: {
      type: String,
      required: true,
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        required: true,
      },
    },
    uploadedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    timesReported: {
      type: Number,
      default: 0,
    },
    upvotes: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true
  }
);

// Index for geo queries like nearby posts
postSchema.index({ location: '2dsphere' });

// db.posts.dropIndexes()
// db.posts.createIndex({ location: "2dsphere" })

const Post = mongoose.model('Post', postSchema);
export default Post;
