const authenticateToken =require("./middleware/authMiddleware");
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const SECRET_KEY = "roadassist_secret_key";

app.use(cors());
app.use(express.json());

// Store requests temporarily in memory
let requests = [];

let mechanicApplications = [];

let approvedMechanics = [];

let requestCounter = 1;

let mechanicCounter = 1;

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

// Request Assistance API
app.post("/request-mechanic", (req, res) => {

    const request = {

        id: requestCounter++,

        ...req.body,

        status: "Pending",

        acceptedBy: null,

        assignedMechanicId: null,

        currentStage:"Waiting",

        createdAt: new Date(),

        completedAt: null,

        completedTime:null,

        rating: null,

        feedback: "",

        bookingType:
            req.body.bookingType || "Emergency"

    };

    requests.push(request);

    console.log(requests);

    res.json({

        success: true,

        message: "Request Submitted",

        request

    });

});

// Get All Requests API
app.get("/requests", (req, res) => {

    res.json(requests);

});

app.put("/accept-request/:id", (req, res) => {

    const id = Number(req.params.id);

    const {

        mechanicId,

        mechanicName

    } = req.body;

    const request = requests.find(

        r => r.id === id

    );

    if (!request) {

        return res.status(404).json({

            message: "Request not found"

        });

    }

    if (request.status !== "Pending") {

        return res.status(400).json({

            message: "Already accepted"

        });

    }

    request.status = "Accepted";

    request.assignedMechanicId = mechanicId;

    request.assignedMechanicName = mechanicName;

    request.acceptedTime = new Date();

    request.currentStage = "Accepted";

    res.json({

        message: "Job Accepted",

        request

    });

});

app.put("/update-status/:id", (req, res) => {

    const id = parseInt(req.params.id);

    const request =
        requests.find(r => r.id === id);

    if (!request) {

        return res.status(404).json({
            message: "Request Not Found"
        });

    }

    request.status = req.body.status;

    if(req.body.assignedMechanicId){

    request.assignedMechanicId =
        req.body.assignedMechanicId;

    }

    if(req.body.assignedMechanicName){

    request.assignedMechanicName =
        req.body.assignedMechanicName;

    }

    if (req.body.status === "Completed") {

        request.completedAt =
            new Date();

    }

    res.json({

        success: true,

        message: "Status Updated"

    });

});

app.delete("/delete-request/:id", (req, res) => {

    const id = parseInt(req.params.id);

    requests =
        requests.filter(
            r => r.id !== id
        );

    res.json({

        success: true,

        message: "Deleted"

    });

});

//Apply Mechanic
app.post("/apply-mechanic", (req, res) => {

    const mechanic = {

        id: mechanicCounter++,

        ...req.body,

        status: "Pending",

        rating: 5,

        jobsCompleted: 0,

        available: true,

        joinedAt: new Date()

    };

    mechanicApplications.push({
    id: mechanicApplications.length + 1,

    fullName: req.body.fullName,
    phoneNumber: req.body.phoneNumber,
    email: req.body.email,

    workshopName: req.body.workshopName,

    experience: req.body.experience,

    specialization: req.body.specialization,

    address: req.body.address,

    latitude: req.body.latitude,
    longitude: req.body.longitude,

    status: "Pending",

    rating: 0,

    totalJobs: 0,

    available: true
});

    res.json({

        success: true,

        message:
            "Application Submitted Successfully"

    });

});

app.get("/mechanic-applications",(req, res) => {

    res.json(
      mechanicApplications
    );

  }
);

// Get Approved Mechanics

app.get("/approved-mechanics", (req, res) => {

    res.json(approvedMechanics);

});

// Approve Mechanic

app.put("/approve-mechanic/:id", (req, res) => {

    const id = parseInt(req.params.id);

    const mechanic = mechanicApplications.find(
        m => m.id === id
    );

    if (!mechanic) {
        return res.status(404).json({
            message: "Mechanic not found"
        });
    }

    mechanic.status = "Approved";

    approvedMechanics.push(mechanic);

    res.json({
        message: "Mechanic Approved Successfully"
    });

});


// Reject Mechanic

app.put("/reject-mechanic/:id", (req,res)=>{

    const id = parseInt(req.params.id);

    const mechanic = mechanicApplications.find(
        m => m.id === id
    );

    if(!mechanic){

        return res.status(404).json({
            message:"Mechanic Not Found"
        });

    }

    mechanic.status = "Rejected";

    res.json({
        message:"Rejected Successfully"
    });

});

// Home Route
app.get("/", (req, res) => {
  res.send("RoadAssist Backend Running");
});

// Start Server
app.listen(5000, () => {
  console.log("RoadAssist Backend Running on Port 5000");
});