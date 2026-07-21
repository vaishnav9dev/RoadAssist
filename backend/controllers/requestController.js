const requests = require("../data/requests");

const createRequest = (req, res) => {
  const requestData = req.body;

  requests.push(requestData);

  res.status(201).json({
    success: true,
    message: "Mechanic request created successfully",
    data: requestData
  });
};

const getRequests = (req, res) => {
  res.json(requests);
};

module.exports = {
  createRequest,
  getRequests
};