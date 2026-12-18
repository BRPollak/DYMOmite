// Compiled only by localUsb('tests/usb'). Exercise the real validator,
// control pipe and transfer loop with a file in place of the USB device.
#define main unused_hardware_main
#include "../../../scripts/dymo-usb.c"
#undef main

static FILE *capture;

static IOReturn record_write(void *self, UInt8 pipe, void *data, UInt32 size, UInt32 idle, UInt32 timeout) {
    (void)self;
    if (!pipe || !idle || !timeout || !size) return kIOReturnError;
    if (!capture) return size == 2 ? kIOReturnError : kIOReturnSuccess; // Fail the stop feed.
    return fwrite(data, 1, size, capture) == size ? kIOReturnSuccess : kIOReturnError;
}

static int simulate(const char *path, Job *job) {
    if (!job || !job->controlled) return FAILED;
    if (strcmp(path, "fail-feed") && !(capture = fopen(path, "wbx"))) return FAILED;
    IOUSBInterfaceInterface182 fake = { .WritePipeTO = record_write };
    IOUSBInterfaceInterface182 *interface = &fake;
    int result = transfer(&interface, 1, job);
    if (capture) fclose(capture);
    return result;
}

int main(int argc, char **argv) {
    return dispatch(argc, argv, simulate);
}
