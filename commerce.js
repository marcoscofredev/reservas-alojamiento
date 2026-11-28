const fs=require('node:fs');
const {createBookingStore}=require('./booking-store');
const {createEmailWorkflow}=require('./email-workflow');
const {createGmailMailer,tokenFile}=require('./gmail-mailer');
function createCommerce(pool,secret) {
    const enabled=process.env.MAIL_ENABLED==='1'&&fs.existsSync(tokenFile);
    const mailer=enabled?createGmailMailer():null;
    const workflow=createEmailWorkflow(pool,{secret,send:mailer?message=>mailer.send(message):undefined});
    return {bookings:createBookingStore(pool,{workflow}),workflow,secret};
}
module.exports={createCommerce};
