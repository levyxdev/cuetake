#import <AppKit/AppKit.h>
#import <IOSurface/IOSurfaceObjC.h>

NS_ASSUME_NONNULL_BEGIN

typedef NS_ENUM(NSUInteger, TouchPhase) { TouchPhaseDown = 1, TouchPhaseUp = 2, TouchPhaseMove = 6 };

/**
 * One booted device of the iOS Simulator, driven through the private frameworks Xcode itself drives it
 * by (ADR 0026): CoreSimulator for its screen, SimulatorKit for touches and keys, and
 * AccessibilityPlatformTranslation for its elements. Every private call CueTake makes is in this file, and
 * each is looked up when it is first needed, so an Xcode that lacks one gives an error, not a crash.
 */
@interface SimulatorBridge : NSObject

/** Connects to the booted device `udid` of the Xcode at `developer` (its Contents/Developer), and has it show its own keyboard where text is typed. */
- (nullable instancetype)initWithUDID:(NSString *)udid developer:(NSString *)developer error:(NSError **)error;
- (instancetype)init NS_UNAVAILABLE;

/** The device's screen, as it is now. */
@property (readonly) IOSurface *screen;
/** Calls `handler`, on a queue of the Simulator's, each time the screen shows something new. */
- (void)onChange:(void (^)(void))handler;

/** Sends a touch at `point` of a screen `size` points across. False when the Simulator took none: it takes a move only 16 ms after the last. */
- (BOOL)touch:(TouchPhase)phase at:(CGPoint)point size:(CGSize)size;
/** Presses or releases the key of a hardware keyboard with this USB HID `usage`. */
- (void)key:(uint32_t)usage down:(BOOL)down;

/** The App in front, or nil while the device tells none, as just after an App starts. */
- (nullable NSAccessibilityElement *)frontApp;
/** The elements inside `element`. */
- (NSArray<NSAccessibilityElement *> *)childrenOf:(NSAccessibilityElement *)element;
/** The device's process that `element` belongs to, and what names the element there as long as it lives. */
- (pid_t)processOf:(NSAccessibilityElement *)element;
- (NSString *)identityOf:(NSAccessibilityElement *)element;

@end

NS_ASSUME_NONNULL_END
