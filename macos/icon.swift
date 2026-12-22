import AppKit
let target = URL(fileURLWithPath:CommandLine.arguments[1])
let logo = NSImage(contentsOfFile:"apps/web/src/mark.svg")!
for scale in [1,2] {
    for unit in [16,32,128,256,512] {
        let n = unit * scale, side = CGFloat(n)
        let bitmap = NSBitmapImageRep(bitmapDataPlanes:nil, pixelsWide:n, pixelsHigh:n,
            bitsPerSample:8, samplesPerPixel:4, hasAlpha:true, isPlanar:false,
            colorSpaceName:.deviceRGB, bytesPerRow:0, bitsPerPixel:0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:bitmap)!
        let bounds = NSRect(x:0,y:0,width:side,height:side)
        let tile = NSBezierPath(roundedRect:bounds.insetBy(dx:side*0.073,dy:side*0.073),
            xRadius:side*0.195,yRadius:side*0.195)
        NSGradient(starting:NSColor(srgbRed:0.32,green:0.53,blue:1,alpha:1),
                   ending:NSColor(srgbRed:0.21,green:0.15,blue:0.75,alpha:1))!.draw(in:tile,angle:-60)
        let cg = NSGraphicsContext.current!.cgContext
        cg.beginTransparencyLayer(auxiliaryInfo:nil)
        logo.draw(in:bounds.insetBy(dx:0.212*side,dy:0.212*side))
        cg.setBlendMode(.sourceIn)
        NSColor.white.setFill()
        bounds.fill()
        cg.endTransparencyLayer()
        NSGraphicsContext.restoreGraphicsState()
        let suffix = scale == 1 ? "" : "@2x"
        try bitmap.representation(using:.png,properties:[:])!.write(to:target.appendingPathComponent("icon_\(unit)x\(unit)\(suffix).png"))
    }
}
