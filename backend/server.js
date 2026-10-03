const authenticateToken =require("./middleware/authMiddleware");
const express = require("express");
const cors = require("cors");
const requestRoutes = require("./routes/requestRoutes");
const mechanicRoutes = require("./routes/mechanicRoutes");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");


const app = express();
const SECRET_KEY = "roadassist_secret_key";

app.use(cors());
app.use(express.json());
app.use(requestRoutes);
app.use(mechanicRoutes);

let users=[];

users.push({
    id:1,
    name:"Admin",
    email:"admin@roadassist.com",
    password:bcrypt.hashSync("admin123",10),
    phone:"9999999999",
    role:"admin"
});

app.post("/register", async (req,res)=>{

    const {
        name,
        email,
        phone,
        password
    } = req.body;

    const existingUser = users.find(
        user=>user.email===email
    );

    if(existingUser){

        return res.status(400).json({
            success:false,
            message:"Email already registered"
        });

    }

    const hashedPassword =
    await bcrypt.hash(password,10);

    const user={

        id:users.length+1,

        name,

        email,

        phone,

        password:hashedPassword,

        role:"customer"

    };

    users.push(user);

    res.json({

        success:true,

        message:"Registration Successful"

    });

});

app.post("/login", async (req,res)=>{

    const {email,password}=req.body;

    const user=users.find(

        u=>u.email===email

    );

    if(!user){

        return res.status(404).json({

            success:false,

            message:"User not found"

        });

    }

    const validPassword=
    await bcrypt.compare(

        password,

        user.password

    );

    if(!validPassword){

        return res.status(401).json({

            success:false,

            message:"Incorrect Password"

        });

    }

    const token=jwt.sign(

        {

            id:user.id,

            role:user.role

        },

        SECRET_KEY,

        {

            expiresIn:"7d"

        }

    );

    res.json({

        success:true,

        token,

        role:user.role,

        name:user.name

    });

});

// Services API
app.get("/services", (req, res) => {
  res.json([
    "Puncture Repair",
    "Fuel Delivery",
    "Battery Support",
    "EV Charging",
    "Towing Service"
  ]);
});


// Home Route
app.get("/", (req, res) => {
  res.send("RoadAssist Backend Running");
});

// Start Server
app.listen(5000, () => {
  console.log("RoadAssist Backend Running on Port 5000");
});