const fs=require('node:fs');
const {createBookingStore}=require('./booking-store');
const {createEmailWorkflow}=require('./email-workflow');
const {createGmailMailer,tokenFile}=require('./gmail-mailer');
function createCommerce(pool,secret) {
    const configured=process.env.MAIL_ENABLED==='1';
    const enabled=configured&&fs.existsSync(tokenFile);
    const mailer=enabled?createGmailMailer():null;
    const workflow=createEmailWorkflow(pool,{secret,send:mailer?message=>mailer.send(message):undefined});
    workflow.mailHealth=()=>mailer?.status()||{state:configured?'reauthorize':'disabled',checkedAt:null};
    workflow.checkMail=()=>mailer?mailer.check():Promise.resolve(workflow.mailHealth());
    return {bookings:createBookingStore(pool,{workflow}),workflow,secret};
}
module.exports={createCommerce};
