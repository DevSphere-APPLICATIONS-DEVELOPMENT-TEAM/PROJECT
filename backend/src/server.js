require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { initSeatSocket, startSeatExpirySweep } = require('./socket/seatSocket');

const authRoutes = require('./routes/authRoutes');
const driverRoutes = require("./routes/driverRoutes");
const rideRoutes = require('./routes/rideRoutes');
const bookingRoutes = require('./routes/bookingRoutes');
const locationRoutes = require('./routes/locationRoutes');
const messageRoutes = require('./routes/messageRoutes');
const authMiddleware = require('./middleware/authMiddleware');
const { updateDuitNowQr } = require('./controllers/driverController');

const app = express();
const server = http.createServer(app);
initSeatSocket(server);

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false }));
app.use('/api/auth', authRoutes);
app.use("/api/drivers", driverRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/bookings', bookingRoutes);
app.put('/api/driver/qr', authMiddleware, updateDuitNowQr);
app.use('/api/locations', locationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/push', require('./routes/pushRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));

app.get('/', (req, res) => {
  res.send('Carpool API is running');
});

const startServer = async () => {
  try {
    await connectDB();

    const PORT = process.env.PORT || 5000;

    startSeatExpirySweep();

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });

  } catch (error) {
    console.error('Database error:', error.message);
    process.exit(1);
  }
};

startServer();
