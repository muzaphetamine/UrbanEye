import dotenv from "dotenv";
import express from "express";
import bcrypt from "bcrypt";
import connectDB from "./db/index.js";
import User from "./models/user.models.js";
import Post from "./models/post.models.js";
import path, { dirname } from 'path';
import { fileURLToPath } from 'url';
import multer from "multer";
import fs from "fs";
// import { ApiError } from "./utils/ApiError.js";
// import { asyncHandler } from "./utils/asyncHandler.js";
// import { ApiResponse } from "./utils/ApiResponse.js"

import { uploadOnCloudinary, deleteFromCloudinary } from "./utils/cloudinary.js";


dotenv.config(
  { path: "./.env" }
)

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express()
const PORT = process.env.PORT || 8425

app.use(express.static(path.join(__dirname, '../frontend/src')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/src/index.html'));
});



connectDB()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server runnin on port ${PORT}, waddup!`)
    })
  })
  .catch((err) => {
    console.log("MongoDB connection error\n", err)
  })


app.post("/api/register", async (req, res) => {
  const { username, email, password } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return res.status(400).json({ message: "User already exists" });
  }

  const newUser = new User({ username, email, password });
  await newUser.save();

  res.status(201).json({ message: "User registered successfully" });
});


app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    // 1. Check if user exists
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // 2. Compare password
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password" });
    }

    // 3. Success!
    res.status(200).json({ message: "Login successful", username: user.username });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ message: "Server error" });
  }
});


const upload = multer({ dest: 'temp/' });

app.post("/api/upload-avatar", upload.single('avatar'), async (req, res) => {
  const avatarLocalPath = req.file?.path
  if (!avatarLocalPath) {
    //throw new ApiError(400, "File is required")
    res.status(400).json({
      success: false,
      message: 'File is required',
    });
  }

  const avatar = await uploadOnCloudinary(avatarLocalPath);

  // fs.unlinkSync(avatarLocalPath);
  // console.log(avatar.url);
  if (fs.existsSync(avatarLocalPath)) {
    fs.unlinkSync(avatarLocalPath);
  }

  if (!avatar.url) {
    //throw new ApiError(500, "Something went wrong while uplaoding avatar")
    res.status(500).json({
      success: false,
      message: 'Something went wrong while uploading avatar',
    });
  }

  const user = await User.findByIdAndUpdate(
    req.user?._id,
    {
      $set: {
        avatar: avatar.url
      }
    },
    { new: true }
  ).select("-password")

  return res.status(200).json({
    success: true,
    message: 'Avatar uploaded successfully'
  });
})

app.get('/api/posts', async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      minReports = 0,
      sortBy = 'createdAt',
      order = 'desc',
      nearLng,
      nearLat,
      maxDistance = 500 // meters
    } = req.query;

    const filters = {
      timesReported: { $gte: Number(minReports) }
    };

    // Only use $near in .find()
    if (nearLng && nearLat) {
      filters.location = {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(nearLng), parseFloat(nearLat)]
          },
          $maxDistance: Number(maxDistance)
        }
      };
    }

    const sortOptions = {};
    sortOptions[sortBy] = order === 'desc' ? -1 : 1;

    const posts = await Post.find(filters)
      .sort(sortOptions)
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await Post.countDocuments(filters);

    res.json({
      total,
      page: Number(page),
      limit: Number(limit),
      posts
    });
  } catch (err) {
    console.error('GET /api/posts error:', err);
    res.status(500).json({ error: err.message });
  }
});

// app.post('/api/posts', async (req, res) => {
//   try {
//     const { title, uploadedBy, location } = req.body;

//     if (!location || typeof location.coordinates[0] !== 'number' || typeof location.coordinates[1] !== 'number') {
//       return res.status(400).json({ error: 'Location must be provided as { lat: number, lng: number }' });
//     }

//     // Deconstruct and swap lat,lng to GeoJSON [lng, lat]
//     const geoLocation = {
//       type: 'Point',
//       coordinates: [location.coordinates[1], location.coordinates[0]]
//     };

//     const postlocalpath = req.file?.path
//     if (!postlocalpath) {
//       //throw new ApiError(400, "File is required")
//       res.status(400).json({
//         success: false,
//         message: 'File is required',
//       });
//     }

//     const postimage = await uploadOnCloudinary(postlocalpath);

//     // fs.unlinkSync(avatarLocalPath);
//     // console.log(avatar.url);
//     if (fs.existsSync(postlocalpath)) {
//       fs.unlinkSync(postlocalpath);
//     }

//     if (!postimage.url) {
//       //throw new ApiError(500, "Something went wrong while uplaoding avatar")
//       res.status(500).json({
//         success: false,
//         message: 'Something went wrong while uploading avatar',
//       });
//     }

//     const post = new Post({
//       title,
//       imageUrl: postimage.url,
//       location: geoLocation,
//       uploadedBy,
//     });

//     await post.save();

//     res.status(201).json(post);
//   } catch (err) {
//     res.status(400).json({ error: err.message });
//   }
// });
app.post('/api/posts', upload.single('image'), async (req, res) => {
  try {
    let { title, uploadedBy, location } = req.body;

    // Parse location
    try {
      location = JSON.parse(location);
    } catch (err) {
      return res.status(400).json({ error: 'Invalid location format' });
    }

    if (!location || typeof location.coordinates[0] !== 'number' || typeof location.coordinates[1] !== 'number') {
      return res.status(400).json({ error: 'Location must be provided as { coordinates: [lat, lng] }' });
    }

    const geoLocation = {
      type: 'Point',
      coordinates: [location.coordinates[1], location.coordinates[0]],
    };

    const postlocalpath = req.file?.path;
    if (!postlocalpath) {
      return res.status(400).json({
        success: false,
        message: 'File is required',
      });
    }

    const postimage = await uploadOnCloudinary(postlocalpath);

    if (fs.existsSync(postlocalpath)) {
      fs.unlinkSync(postlocalpath);
    }

    if (!postimage?.url) {
      return res.status(500).json({
        success: false,
        message: 'Something went wrong while uploading image',
      });
    }

    const post = new Post({
      title,
      imageUrl: postimage.url,
      location: geoLocation,
      uploadedBy,
    });

    await post.save();

    res.status(201).json(post);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});


app.get('/api/home-posts', async (req, res) => {
  try {
    const { page = 1, sortBy = 'location', nearLat, nearLng, maxDistance = 12000 } = req.query;
    const limit = 10;
    const skip = (page - 1) * limit;
    console.log("lat", nearLat, "lng", nearLng);
    const filters = { timesReported: { $lt: 50 } };

    let sort = { createdAt: -1 }; // default sort by latest
    if (sortBy === 'upvotes') {
      sort = { upvotes: -1 };
    }

    if (sortBy === 'location' && nearLat && nearLng) {
      filters.location = {
        $nearSphere: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(nearLat), parseFloat(nearLng)],
          },
          $maxDistance: parseInt(maxDistance),
        }
      };
    }

    const posts = await Post.find(filters)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('uploadedBy', 'username avatar');

    res.json({ posts });
  } catch (err) {
    console.error('Error fetching posts:', err);
    res.status(500).json({ error: 'Failed to load posts' });
  }
});
