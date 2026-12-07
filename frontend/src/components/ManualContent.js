export const userManual = {
  title: "End User Manual",
  subtitle: "A practical guide to customer registration, route search, quotations, shipment tracking, and account details.",
  fileName: "maritime-platform-user-manual.pdf",
  sections: [
    {
      title: "Accessing the User Manual",
      intro: "The manual is available from the customer dashboard navigation.",
      steps: [
        "Sign in with a Customer account to open the dashboard.",
        "Select Help / User Manual in the left sidebar. This opens the guide in the platform.",
        "Use the contents links to jump to a topic, or select Download PDF to save a portable copy."
      ]
    },
    {
      title: "Registering and Signing In",
      steps: [
        "On the sign-in screen, select the Customer tab.",
        "For a new account, choose Register now, then enter your full name, email address, and password and select Create account.",
        "After successful registration, the sign-in form reappears automatically. Enter your email address or registered full name and password.",
        "Optionally select Remember me on the sign-in screen, then select Sign in.",
        "If you already have an account, sign in directly. Admin accounts must use the Admin tab instead."
      ]
    },
    {
      title: "Searching Routes and Selecting Ports",
      intro: "Route requests are made from Search Routes, shown as Find Best Shipping Route on the page.",
      steps: [
        "Choose Search Routes in the sidebar or Search routes on the customer dashboard.",
        "Choose an Origin Port and a different Destination Port from the available lists.",
        "The port choices come from routes currently available in the platform. If the list is empty, wait for loading or retry after the service is available.",
        "Do not select the same port for both fields; the platform will not run that request."
      ]
    },
    {
      title: "Entering Cargo Details and Service Level",
      steps: [
        "Choose the Cargo Type that best matches the shipment: Dangerous Goods, Dry Bulk Cargo, Electronics, General Cargo, Pharmaceuticals, Project Cargo, Refrigerated Cargo, or Vehicles / Automotive.",
        "Choose one of the Service Level options: Alternative, Express, or Standard. These are the levels currently offered in the search form.",
        "Enter the number of Containers. The form requires at least one.",
        "Review the origin, destination, cargo type, service level, and container count before continuing."
      ]
    },
    {
      title: "Reviewing Route Results and Comparison",
      steps: [
        "Select Find Best Route and wait for route analysis to finish.",
        "Review the recommended route ID, transit time in days, distance in nautical miles, transshipments, selected service level, and estimated freight.",
        "Compare the available route options in the Route Comparison table using transit time, distance, transshipments, service level, and estimated freight.",
        "The current form submits the request for the recommended route; the comparison table is for review and does not provide a separate alternative-route selection control.",
        "Read the pricing disclaimer. Freight shown in route results is an estimate, not a confirmed final shipping price."
      ]
    },
    {
      title: "Generating and Reviewing Quotations",
      steps: [
        "A successful route search also generates and saves a quotation for the request. The page shows quotation pricing details when those details load successfully.",
        "Open My Quotations in the sidebar to see saved quotation records, or use View History on the customer dashboard.",
        "Review the quotation ID, date, origin, destination, cargo type, service level, container count, amount, and the admin and customer status columns.",
        "Use Refresh Quotations to reload the history.",
        "Quotation amounts are estimates. Check the displayed amount and quotation PDF before making a decision."
      ]
    },
    {
      title: "Understanding Quotation Status and Decisions",
      steps: [
        "New quotations show Pending Approval while the administrator has not reviewed them.",
        "When the administrator approves a quotation, its admin status becomes Approved. If it is rejected, the rejection reason or instruction is shown in Admin Feedback / Review.",
        "Only an admin-approved quotation can be accepted or declined. For an approved quotation with a pending customer decision, select Accept or Decline in My Quotations.",
        "Accepting an approved quotation creates a shipment and starts shipment tracking. Declining records your decision; it does not create shipment tracking.",
        "After accepting, use Track Shipment on the quotation row to open its tracking view."
      ]
    },
    {
      title: "Downloading a Quotation PDF",
      steps: [
        "Open My Quotations and locate the quotation.",
        "Select Download PDF in that quotation's actions.",
        "Save or open the downloaded quotation PDF from your browser's download location. The PDF belongs to the selected quotation."
      ]
    },
    {
      title: "Tracking a Shipment",
      steps: [
        "Select My Shipments in the sidebar, or choose Track Shipment from an accepted quotation.",
        "For a specific quotation, the tracking view is filtered to its associated shipment. Use Back to My Quotations to return to the quotation list.",
        "Review the shipment ID, quotation ID, origin, destination, current status, and estimated delivery date.",
        "Follow the tracking timeline and its recorded update times. Select Refresh Tracking to fetch the latest status.",
        "The route map displays a status-based estimated position where port coordinates are supported. It is not live GPS or AIS tracking."
      ]
    },
    {
      title: "Profile and Account Details",
      steps: [
        "Select Profile in the sidebar to open My Profile.",
        "The page displays your registered name, email address, and User Account label.",
        "The current customer Profile page is view-only; it does not offer name, email, or password editing controls.",
        "Use Logout in the top bar or sidebar when you have finished."
      ]
    }
  ]
};

export const adminManual = {
  title: "Admin Manual",
  subtitle: "A practical guide to dashboard oversight, user and route administration, quotation review, reporting, shipments, and account security.",
  fileName: "maritime-platform-admin-manual.pdf",
  sections: [
    {
      title: "Admin Login and Manual Access",
      steps: [
        "On the sign-in screen, choose the Admin tab.",
        "Enter the administrator email address and password, then select Sign in. Admin login uses the administrator email address.",
        "After signing in, select Admin Manual in the sidebar to read this guide.",
        "Select Download PDF to save a copy. Use Logout when your admin work is complete."
      ]
    },
    {
      title: "Dashboard Statistics and Quick Actions",
      steps: [
        "The Dashboard shows Total Users and Total Quotations, plus quotation counts for Pending, Approved, Accepted, Rejected, and Declined.",
        "Use the Quick Actions cards to open Manage Users, Manage Routes, View Quotations, Quotation Analytics, Manage Shipments, or Manage Pricing.",
        "Use the sidebar to navigate to Dashboard, Quotation Analytics, Users, Routes, Pricing Management, Quotations, Shipments, and Profile & Security.",
        "Statistics summarize the records currently returned by the application; open the corresponding page to inspect or refresh its detailed records."
      ]
    },
    {
      title: "Managing Users",
      steps: [
        "Open Users from the sidebar or choose Manage Users from Dashboard > Quick Actions.",
        "Use Search users to filter registered accounts by name or email. Select Refresh Users to reload the list.",
        "Select View to see a user's account details and counts for route selections, quotations, and shipments.",
        "Select Edit to change the user's full name, email address, or role (User or Administrator), then select Save Changes.",
        "Select Deactivate or Activate to change an account's active status. A deactivated account cannot sign in.",
        "Select Delete to remove an account when permitted. Accounts with related records cannot be deleted; you cannot deactivate or delete your own account, and the last active administrator cannot be removed."
      ]
    },
    {
      title: "Managing Routes",
      steps: [
        "Open Routes in the sidebar or choose Manage Routes on the dashboard.",
        "Use Search routes to find a route by route ID, origin, or destination. Filter by Service level or select Refresh.",
        "Select Add Route and enter its route ID, origin, destination, service level, distance in nautical miles, transit time in days, transshipments, and estimated freight in USD. Select Create Route.",
        "Select Edit on a route row to update its route details, then select Save Changes.",
        "Select Delete on a route row and confirm the prompt to remove it. Route changes affect the routes available to customer searches."
      ]
    },
    {
      title: "Managing Pricing",
      steps: [
        "Open Pricing Management in the sidebar or choose Manage Pricing on the dashboard.",
        "Use the route selector and Search pricing filter to find a route pricing configuration or Pricing ID.",
        "Select Add Pricing and enter the Pricing ID and route-specific Fuel Surcharge, Port Charge, Demand Factor, Risk Surcharge, and Target Margin values. Select Create Route Pricing.",
        "Select Edit on a configuration to change its values, then select Save Changes. Select Delete and confirm to remove a configuration.",
        "Review Pricing History below the configurations to see recorded changes, previous and updated values, timestamps, and the administrator name.",
        "Estimated base freight is maintained in the route form under Routes; the Pricing Management form contains the route pricing fields listed above."
      ]
    },
    {
      title: "Reviewing and Deciding Quotations",
      steps: [
        "Open Quotations in the sidebar or choose View Quotations on the dashboard. The page is titled All Quotations for administrators.",
        "Review each quotation's ID, date, customer shipment details, amount, admin status, customer status, and review feedback.",
        "For a quotation with Pending admin and customer statuses, select Approve or Reject. Choose a suggested instruction or reason from the feedback control.",
        "For an approval, the instruction is optional unless you choose Other; if you choose Other, you may enter a custom instruction. For a rejection, a reason is required; choose Other to enter a required custom reason.",
        "Select Confirm Approved or Confirm Rejected to save the decision and feedback. The reviewed status, feedback, and review time appear in the quotation row.",
        "Expand View internal pricing details to review the available freight, cost, demand, profit, margin, and final quotation breakdown.",
        "A customer can accept or decline only after approval. Rejected or already reviewed quotations do not offer another admin decision."
      ]
    },
    {
      title: "Monthly Quotation Analytics",
      steps: [
        "Open Quotation Analytics from the sidebar or the dashboard Quick Actions.",
        "Choose Month and year to load analytics for a calendar month.",
        "Review Total Quotations Generated, Approved Quotations, Rejected Quotations, and Pending Quotations.",
        "Review Customer Demand by Cargo Type, Quotation Status Distribution, and Quotation Approval Analysis for the selected month.",
        "Use Search quotations to filter the month's quotation summary by customer, port, cargo, service level, or quotation ID; use Status to filter All, Approved, Rejected, or Pending."
      ]
    },
    {
      title: "Downloading Quotation Reports",
      steps: [
        "On Quotation Analytics, choose a Report type: Monthly quotation report, Quotation status report, or Complete quotation report.",
        "Monthly and status reports use the month and year selected in the analytics page. The complete report includes all available quotation records.",
        "Select Download PDF, Download CSV, or Download Excel to download the report in that format.",
        "Wait for the download to finish. If an error is displayed, review the message and retry after confirming the admin session is active."
      ]
    },
    {
      title: "Managing Shipments",
      steps: [
        "Open Shipments in the sidebar or choose Manage Shipments on the dashboard.",
        "Review shipment ID, quotation ID, customer, route, current status, and estimated delivery details. Select Refresh to reload the list.",
        "For a shipment, choose a later status in its status control and select Update.",
        "Shipment statuses must move forward through Quotation Approved, Shipment Confirmed, Booking Completed, In Transit, Reached Destination Port, Out for Delivery, and Delivered. Previous or same-stage updates are not accepted.",
        "Successful changes are recorded in the shipment timeline and are visible to the customer in My Shipments."
      ]
    },
    {
      title: "Profile and Security",
      steps: [
        "Open Profile & Security in the sidebar.",
        "To change the admin sign-in email, enter a New email address. The current email is shown on the page.",
        "Enter the Current password to confirm the update. To change the password as well, enter and confirm the New password.",
        "Leave both new password fields blank if you only want to change the email. Select Update Credentials to submit.",
        "After changing the email, use the new email for future admin sign-ins. Select Logout to end the current session."
      ]
    }
  ]
};
