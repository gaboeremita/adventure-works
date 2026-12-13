import { createApp } from './app.ts';
import { startSchedule } from './console/kernel.ts';

const port = Number(process.env.PORT ?? 3000);

createApp().listen(port, () => {
    console.log(`Adventure Works app listening on port ${port}`);
});

startSchedule();
